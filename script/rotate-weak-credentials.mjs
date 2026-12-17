/**
 * Rotaciona/desativa credenciais fracas encontradas pela auditoria.
 *
 * Dry-run (padrão):
 *   node --env-file=.env script/rotate-weak-credentials.mjs
 *
 * Aplicar:
 *   node --env-file=.env script/rotate-weak-credentials.mjs --apply
 *
 * Ações:
 * - Familiares com senha fraca: remove portalPassword, portalAccess=false, limpa invite
 * - Users suspeitos com senha fraca: gera senha forte aleatória e atualiza o hash
 *   (imprime a senha uma vez no stdout; guarde e apague o log)
 */
import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import pg from "pg";

const APPLY = process.argv.includes("--apply");
const HASH_PREFIX = "pbkdf2_sha256";
const HASH_ITERATIONS = 310000;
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

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = pbkdf2Sync(password, salt, HASH_ITERATIONS, KEY_LENGTH, "sha256").toString("hex");
  return `${HASH_PREFIX}$${HASH_ITERATIONS}$${salt}$${key}`;
}

function verifyPassword(password, storedValue) {
  if (!storedValue) return false;
  if (!String(storedValue).startsWith(`${HASH_PREFIX}$`)) {
    if (storedValue === password) return true;
    const left = createHash("sha256").update(`legacy:${storedValue}`).digest();
    const right = createHash("sha256").update(`legacy:${password}`).digest();
    return timingSafeEqual(left, right);
  }
  const [, iterText, salt, storedHex] = String(storedValue).split("$");
  const iterations = Number(iterText);
  if (!iterText || !salt || !storedHex || !Number.isFinite(iterations) || iterations <= 0) return false;
  const expected = Buffer.from(storedHex, "hex");
  const derived = pbkdf2Sync(password, salt, iterations, KEY_LENGTH, "sha256");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

function matchesAnyWeak(hash) {
  for (const candidate of WEAK_PASSWORDS) {
    if (verifyPassword(candidate, hash)) return candidate;
  }
  return null;
}

function looksLikeSeedUsername(username) {
  const value = String(username || "").trim().toLowerCase();
  if (!value) return false;
  if (value === "admin" || value === "administrador" || value === "superadmin" || value.startsWith("admin.")) return true;
  return false;
}

function randomPassword() {
  return `Ec!${randomBytes(12).toString("base64url")}`;
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  const users = await client.query(`
    SELECT id, username, role, active, organization_id, password
    FROM users
    ORDER BY id
  `);
  const family = await client.query(`
    SELECT id, name, portal_username, portal_access, organization_id, portal_password
    FROM family_members
    WHERE portal_password IS NOT NULL AND portal_password <> ''
    ORDER BY id
  `);

  const userActions = [];
  for (const row of users.rows) {
    const suspect = looksLikeSeedUsername(row.username) || row.role === "superadmin";
    if (!suspect) continue;
    const weak = matchesAnyWeak(row.password);
    if (!weak) continue;
    const nextPassword = randomPassword();
    userActions.push({
      id: row.id,
      username: row.username,
      role: row.role,
      organizationId: row.organization_id,
      matchedPassword: weak,
      nextPassword,
    });
  }

  const familyActions = [];
  for (const row of family.rows) {
    const weak = matchesAnyWeak(row.portal_password);
    if (!weak) continue;
    familyActions.push({
      id: row.id,
      name: row.name,
      portalUsername: row.portal_username,
      organizationId: row.organization_id,
      matchedPassword: weak,
    });
  }

  if (!APPLY) {
    console.log(JSON.stringify({
      mode: "dry-run",
      applyHint: "Reexecute com --apply para gravar.",
      userActions: userActions.map(({ nextPassword, ...rest }) => rest),
      familyActions,
    }, null, 2));
    process.exit(0);
  }

  await client.query("BEGIN");

  for (const action of userActions) {
    await client.query(
      `UPDATE users SET password = $1 WHERE id = $2`,
      [hashPassword(action.nextPassword), action.id],
    );
    await client.query(
      `DELETE FROM user_sessions WHERE (sess::jsonb->'user'->>'id') = $1`,
      [String(action.id)],
    );
  }

  for (const action of familyActions) {
    await client.query(
      `UPDATE family_members
       SET portal_password = NULL,
           portal_access = false,
           portal_invite_token_hash = NULL,
           portal_invite_expires_at = NULL
       WHERE id = $1`,
      [action.id],
    );
  }

  await client.query("COMMIT");

  console.log(JSON.stringify({
    mode: "applied",
    rotatedUsers: userActions.map((a) => ({
      id: a.id,
      username: a.username,
      role: a.role,
      organizationId: a.organizationId,
      temporaryPassword: a.nextPassword,
    })),
    disabledFamilyPortals: familyActions,
    note: "Guarde temporaryPassword agora e apague este log. Familiares precisam de novo convite.",
  }, null, 2));
} catch (error) {
  try { await client.query("ROLLBACK"); } catch {}
  console.error(error);
  process.exit(1);
} finally {
  client.release();
  await pool.end();
}
