/**
 * Auditoria read-only de credenciais fracas / contas seed em produção.
 *
 * Uso:
 *   node --env-file=.env script/audit-weak-credentials.mjs
 *
 * Não altera dados. Lista usuários e familiares com senha conhecida fraca
 * e contas com usernames típicos de seed.
 */
import { createHash, pbkdf2Sync, timingSafeEqual } from "node:crypto";
import pg from "pg";

const HASH_PREFIX = "pbkdf2_sha256";
const KEY_LENGTH = 32;

const WEAK_PASSWORDS = [
  "familia123",
  "superadmin",
  "admin123",
  "admin",
  "12345678",
  "password",
  "easycare",
  "senha123",
];

const SEED_USERNAME_HINTS = [
  "superadmin",
  "admin.bemviver",
  "admin.serenita",
  "joao.silva",
  "ana.santos",
  "claudia.rocha",
  "ricardo.moraes",
];

function verifyPassword(password, storedValue) {
  if (!storedValue) return false;

  if (!String(storedValue).startsWith(`${HASH_PREFIX}$`)) {
    const left = createHash("sha256").update(`legacy:${storedValue}`).digest();
    const right = createHash("sha256").update(`legacy:${password}`).digest();
    return timingSafeEqual(left, right);
  }

  const [, iterText, salt, storedHex] = String(storedValue).split("$");
  const iterations = Number(iterText);
  if (!iterText || !salt || !storedHex || !Number.isFinite(iterations) || iterations <= 0) {
    return false;
  }

  const expected = Buffer.from(storedHex, "hex");
  const derived = pbkdf2Sync(password, salt, iterations, KEY_LENGTH, "sha256");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

async function matchesAnyWeak(hash) {
  for (const candidate of WEAK_PASSWORDS) {
    if (verifyPassword(candidate, hash)) return candidate;
  }
  return null;
}

function looksLikeSeedUsername(username) {
  const value = String(username || "").trim().toLowerCase();
  return SEED_USERNAME_HINTS.some((hint) => value === hint || value.includes(hint));
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const users = await pool.query(`
  SELECT u.id, u.username, u.role, u.active, u.organization_id, o.name AS org_name, u.password
  FROM users u
  LEFT JOIN organizations o ON o.id = u.organization_id
  ORDER BY u.id
`);

const family = await pool.query(`
  SELECT f.id, f.name, f.portal_username, f.portal_access, f.organization_id, o.name AS org_name, f.portal_password
  FROM family_members f
  LEFT JOIN organizations o ON o.id = f.organization_id
  WHERE f.portal_password IS NOT NULL AND f.portal_password <> ''
  ORDER BY f.id
`);

const weakUsers = [];
const seedHintUsers = [];
for (const row of users.rows) {
  if (looksLikeSeedUsername(row.username)) {
    seedHintUsers.push(row);
  }
  const weak = await matchesAnyWeak(row.password);
  if (weak) {
    weakUsers.push({
      id: row.id,
      username: row.username,
      role: row.role,
      active: row.active,
      organizationId: row.organization_id,
      orgName: row.org_name,
      matchedPassword: weak,
    });
  }
}

const weakFamily = [];
for (const row of family.rows) {
  const weak = await matchesAnyWeak(row.portal_password);
  if (weak) {
    weakFamily.push({
      id: row.id,
      name: row.name,
      portalUsername: row.portal_username,
      portalAccess: row.portal_access,
      organizationId: row.organization_id,
      orgName: row.org_name,
      matchedPassword: weak,
    });
  }
}

const seedFlag = await pool.query(`
  SELECT
    (SELECT COUNT(*)::int FROM organizations WHERE cnpj LIKE '12.345.678%') AS seed_like_orgs
`);

console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  allowDatabaseSeed: process.env.ALLOW_DATABASE_SEED === "true",
  nodeEnv: process.env.NODE_ENV || null,
  meta: seedFlag.rows[0],
  summary: {
    usersChecked: users.rows.length,
    familyChecked: family.rows.length,
    weakUsers: weakUsers.length,
    weakFamily: weakFamily.length,
    seedUsernameHints: seedHintUsers.length,
  },
  weakUsers,
  weakFamily,
  seedUsernameHints: seedHintUsers.map((row) => ({
    id: row.id,
    username: row.username,
    role: row.role,
    active: row.active,
    organizationId: row.organization_id,
    orgName: row.org_name,
  })),
  guidance: [
    "Se weakUsers/weakFamily > 0: force reset de senha ou desative a conta.",
    "Confirme ALLOW_DATABASE_SEED != true em produção.",
    "Este script não altera dados.",
  ],
}, null, 2));

await pool.end();
