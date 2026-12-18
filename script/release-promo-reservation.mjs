import "dotenv/config";
import pg from "pg";

const ORG_ID = Number(process.argv[2] || 27);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const { rows } = await pool.query(
  `SELECT id, name, promo_campaign_key, promo_reserved_at, promo_consumed_at
   FROM organizations WHERE id = $1`,
  [ORG_ID],
);
const org = rows[0];
if (!org) throw new Error(`Org ${ORG_ID} não encontrada`);
console.log("before", org);

if (org.promo_reserved_at && !org.promo_consumed_at) {
  await pool.query(
    `UPDATE promo_campaigns SET reserved = GREATEST(reserved - 1, 0) WHERE key = 'first_month_1'`,
  );
  await pool.query(
    `UPDATE organizations SET promo_reserved_at = NULL WHERE id = $1 AND promo_consumed_at IS NULL`,
    [ORG_ID],
  );
  console.log("released");
} else {
  console.log("nothing to release");
}

const promo = await pool.query(
  `SELECT consumed, reserved, "limit" FROM promo_campaigns WHERE key = 'first_month_1'`,
);
console.log("promo", promo.rows[0]);
await pool.end();
