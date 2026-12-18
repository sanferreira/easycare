/**
 * Configura Winker: acordo R$150/mês, cobrança dia 15, só boleto na âncora Stripe.
 * Uso (na VPS): node script/setup-winker-boleto-15.mjs [--checkout]
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import pg from "pg";
import Stripe from "stripe";

const ORG_ID = 18;
const AMOUNT_CENTS = 15000;
const DUE_DAY = 15;
const LABEL = "Acordo Winker R$150";
const WANT_CHECKOUT = process.argv.includes("--checkout");

function nextBillingCycleAnchorUnix(dueDay, from = new Date()) {
  const safeDay = Math.min(Math.max(Math.trunc(dueDay), 1), 28);
  const anchor = new Date(from);
  anchor.setHours(12, 0, 0, 0);
  anchor.setDate(safeDay);
  if (anchor.getTime() <= from.getTime() + 60 * 60 * 1000) {
    anchor.setMonth(anchor.getMonth() + 1);
    anchor.setDate(safeDay);
  }
  return Math.floor(anchor.getTime() / 1000);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, status, custom_plan_enabled, custom_plan_amount_cents,
              custom_plan_interval_count, manual_billing_due_day, stripe_customer_id,
              stripe_subscription_id, manual_access_until
       FROM organizations WHERE id = $1`,
      [ORG_ID],
    );
    const org = rows[0];
    if (!org) throw new Error(`Organização ${ORG_ID} não encontrada.`);

    await pool.query(
      `UPDATE organizations SET
         custom_plan_enabled = true,
         custom_plan_label = $2,
         custom_plan_amount_cents = $3,
         custom_plan_interval = 'month',
         custom_plan_interval_count = 1,
         custom_plan_patient_limit = COALESCE(custom_plan_patient_limit, capacity, 30),
         manual_billing_due_day = $4,
         billing_method = 'stripe',
         lifecycle_stage = 'special',
         status = 'active'
       WHERE id = $1`,
      [ORG_ID, LABEL, AMOUNT_CENTS, DUE_DAY],
    );

    console.log("Winker atualizada:", {
      id: ORG_ID,
      name: org.name,
      email: org.email,
      amount: "R$ 150,00 / mês",
      dueDay: DUE_DAY,
      alreadyLiberatedUntil: org.manual_access_until,
      stripeSubscriptionId: org.stripe_subscription_id,
    });

    if (!WANT_CHECKOUT) {
      console.log("OK. Rode com --checkout para gerar o link do boleto Stripe.");
      return;
    }

    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret) throw new Error("STRIPE_SECRET_KEY ausente.");
    const baseUrl = (process.env.APP_PUBLIC_URL || "https://easycaregestao.com.br").replace(/\/$/, "");
    const stripe = new Stripe(secret);
    const anchor = nextBillingCycleAnchorUnix(DUE_DAY);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: org.stripe_customer_id || undefined,
      customer_email: org.stripe_customer_id ? undefined : org.email || undefined,
      client_reference_id: String(ORG_ID),
      payment_method_types: ["boleto"],
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: AMOUNT_CENTS,
          product_data: { name: LABEL },
          recurring: { interval: "month", interval_count: 1 },
        },
      }],
      subscription_data: {
        billing_cycle_anchor: anchor,
        proration_behavior: "none",
        metadata: {
          organizationId: String(ORG_ID),
          billingPlan: "custom",
          patientLimit: "30",
          billingDueDay: String(DUE_DAY),
        },
      },
      metadata: {
        organizationId: String(ORG_ID),
        billingPlan: "custom",
        patientLimit: "30",
        billingDueDay: String(DUE_DAY),
      },
      locale: "pt-BR",
      success_url: `${baseUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/billing?checkout=cancelled`,
    });

    if (!session.url || !session.id) throw new Error("Stripe não retornou checkout.");

    const safeUrl = escapeHtml(session.url);
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="refresh" content="0;url=${safeUrl}" />
  <title>EasyCare · Pagamento Winker</title>
  <script>window.location.replace(${JSON.stringify(session.url)});</script>
</head>
<body style="font-family:sans-serif;padding:2rem;color:#05203C">
  <p>Redirecionando para o boleto Stripe…</p>
  <p><a href="${safeUrl}">Clique aqui se não abrir automaticamente</a></p>
</body>
</html>
`;

    const outDir = path.resolve("dist/public");
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, "winker-boleto.html");
    fs.writeFileSync(outFile, html, "utf8");

    console.log("Link EasyCare (use este):");
    console.log(`${baseUrl}/winker-boleto.html`);
    console.log("Stripe session:", session.id);
    console.log("billing_cycle_anchor:", new Date(anchor * 1000).toISOString());
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
