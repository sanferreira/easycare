/**
 * Cria conta Connect Express (BR) com card_payments + transfers.
 * Uso na VPS:
 *   node script/create-stripe-connect-express.mjs email@exemplo.com "Nome Exibido"
 */
import "dotenv/config";
import Stripe from "stripe";

const email = String(process.argv[2] || "").trim();
const displayName = String(process.argv[3] || "Parceiro EasyCare").trim();

if (!email) {
  console.error("Uso: node script/create-stripe-connect-express.mjs email@exemplo.com \"Nome\"");
  process.exit(1);
}

const secret = process.env.STRIPE_SECRET_KEY?.trim();
if (!secret) throw new Error("STRIPE_SECRET_KEY ausente");

const baseUrl = (process.env.APP_PUBLIC_URL || "https://easycaregestao.com.br").replace(/\/$/, "");
const stripe = new Stripe(secret);

const account = await stripe.accounts.create({
  type: "express",
  country: "BR",
  email,
  business_type: "individual",
  capabilities: {
    card_payments: { requested: true },
    transfers: { requested: true },
  },
  business_profile: {
    name: displayName,
    product_description: "Repasse EasyCare (revenue share)",
  },
  metadata: {
    easycare: "revenue_share",
  },
});

const link = await stripe.accountLinks.create({
  account: account.id,
  refresh_url: `${baseUrl}/admin?connect=refresh`,
  return_url: `${baseUrl}/admin?connect=return`,
  type: "account_onboarding",
});

console.log(JSON.stringify({
  accountId: account.id,
  email,
  onboardingUrl: link.url,
  next: [
    "1) Abra o onboardingUrl e complete o cadastro da pessoa",
    "2) Coloque no .env: STRIPE_REVENUE_SHARE_ACCOUNT_ID=" + account.id,
    "3) Opcional: STRIPE_REVENUE_SHARE_PERCENT=15",
    "4) pm2 restart easycare --update-env",
  ],
}, null, 2));
