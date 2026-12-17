import "dotenv/config";
import pg from "pg";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const TARGETS = [
  "Lar Consultoria Empresarial E Ambiental",
  "Rb Consultoria E Negocios Ltda",
  "Serenita Campinas",
  "Village Residencial Sênior",
  "Córtex - Agência & Performance",
  "Embaixador Easycare",
];

function normalize(value) {
  return String(value ?? "")
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  const { rows } = await pool.query(
    "SELECT id, name, status, billing_method, lifecycle_stage FROM organizations ORDER BY name",
  );

  const matched = [];
  for (const target of TARGETS) {
    const targetNorm = normalize(target);
    const found = rows.filter((row) => {
      const nameNorm = normalize(row.name);
      return nameNorm === targetNorm || nameNorm.includes(targetNorm) || targetNorm.includes(nameNorm);
    });
    if (found.length === 0) {
      console.log(`MISSING: ${target}`);
    } else {
      for (const row of found) {
        matched.push(row);
        console.log(`MATCH: ${row.id} | ${row.name} | ${row.status} | ${row.billing_method} | ${row.lifecycle_stage}`);
      }
    }
  }

  const ids = [...new Set(matched.map((row) => row.id))];
  if (ids.length === 0) {
    throw new Error("Nenhuma conta correspondente encontrada.");
  }

  const updated = await pool.query(
    `UPDATE organizations
     SET lifecycle_stage = 'vitalicio',
         billing_method = 'stripe',
         manual_billing_due_day = NULL,
         status = 'active',
         active = true
     WHERE id = ANY($1::int[])
     RETURNING id, name, lifecycle_stage, billing_method, status`,
    [ids],
  );

  console.log("UPDATED_VITALICIO:");
  for (const row of updated.rows) console.log(JSON.stringify(row));

  const migrated = await pool.query(
    `UPDATE organizations
     SET billing_method = 'stripe',
         manual_billing_due_day = NULL
     WHERE billing_method = 'manual_boleto'
     RETURNING id, name`,
  );
  console.log(`MIGRATED_MANUAL_BOLETO_TO_STRIPE: ${migrated.rowCount}`);

  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
