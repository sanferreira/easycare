import type Stripe from "stripe";
import type { PromoCampaign } from "@shared/schema";
import { storage } from "./storage";

export const FIRST_MONTH_PROMO_KEY = "first_month_1";
export const FIRST_MONTH_PROMO_PRICE_CENTS = 100;
export const FIRST_MONTH_PROMO_DEFAULT_LIMIT = 50;
/** Reserva de vaga no checkout (cartão): libera sozinha após 24h se não pagar. */
export const PROMO_RESERVATION_TTL_HOURS = 24;

export function formatPromoCurrency(cents?: number | null, currency = "brl") {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return null;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

export function promoRemaining(campaign: Pick<PromoCampaign, "limit" | "consumed" | "reserved">) {
  return Math.max(0, Number(campaign.limit || 0) - Number(campaign.consumed || 0) - Number(campaign.reserved || 0));
}

export function isPromoOffered(campaign: PromoCampaign | undefined | null) {
  if (!campaign?.active) return false;
  return promoRemaining(campaign) > 0;
}

export function organizationHasPendingPromo(
  org: {
    promoCampaignKey?: string | null;
    promoConsumedAt?: Date | string | null;
  } | null | undefined,
) {
  return Boolean(org?.promoCampaignKey && !org.promoConsumedAt);
}

export function buildPromoStatusPayload(campaign: PromoCampaign) {
  const remaining = promoRemaining(campaign);
  const offered = Boolean(campaign.active && remaining > 0);
  return {
    key: campaign.key,
    active: offered,
    campaignActive: Boolean(campaign.active),
    remaining,
    limit: campaign.limit,
    consumed: campaign.consumed,
    reserved: campaign.reserved,
    firstMonthPriceCents: FIRST_MONTH_PROMO_PRICE_CENTS,
    firstMonthPriceLabel: formatPromoCurrency(FIRST_MONTH_PROMO_PRICE_CENTS) || "R$ 1,00",
    regularPriceCents: campaign.regularPriceCents ?? null,
    regularPriceLabel: formatPromoCurrency(campaign.regularPriceCents) || null,
    activatedAt: campaign.activatedAt ?? null,
  };
}

export async function getFirstMonthPromoStatus() {
  const campaign = await storage.ensurePromoCampaign(FIRST_MONTH_PROMO_KEY);
  return {
    campaign,
    status: buildPromoStatusPayload(campaign),
  };
}

export async function ensureFirstMonthStripeCoupon(
  stripe: Stripe,
  regularPriceAmountCents: number,
  existingCouponId?: string | null,
  plan?: "monthly" | "semiannual" | "annual",
): Promise<{ couponId: string; amountOff: number }> {
  if (!Number.isInteger(regularPriceAmountCents) || regularPriceAmountCents <= FIRST_MONTH_PROMO_PRICE_CENTS) {
    throw new Error("Preço Stripe inválido para montar o cupom de R$1.");
  }

  const amountOff = regularPriceAmountCents - FIRST_MONTH_PROMO_PRICE_CENTS;

  if (existingCouponId) {
    try {
      const existing = await stripe.coupons.retrieve(existingCouponId);
      if (
        !existing.deleted
        && existing.duration === "once"
        && existing.amount_off === amountOff
        && (existing.currency || "brl").toLowerCase() === "brl"
        && existing.valid !== false
      ) {
        return { couponId: existing.id, amountOff };
      }
    } catch {
      // cria cupom novo abaixo
    }
  }

  const listed = await stripe.coupons.list({ limit: 100 });
  const reusable = listed.data.find((coupon) =>
    coupon.metadata?.easycare === FIRST_MONTH_PROMO_KEY
    && coupon.duration === "once"
    && coupon.amount_off === amountOff
    && (coupon.currency || "brl").toLowerCase() === "brl"
    && coupon.valid !== false
    && !coupon.deleted
  );
  if (reusable) {
    return { couponId: reusable.id, amountOff };
  }

  const created = await stripe.coupons.create({
    amount_off: amountOff,
    currency: "brl",
    duration: "once",
    name: plan ? `EasyCare 1º mês R$1 (${plan})` : "EasyCare 1º mês R$1",
    metadata: {
      easycare: FIRST_MONTH_PROMO_KEY,
      firstMonthPriceCents: String(FIRST_MONTH_PROMO_PRICE_CENTS),
      regularPriceCents: String(regularPriceAmountCents),
      ...(plan ? { billingPlan: plan } : {}),
    },
  });

  return { couponId: created.id, amountOff };
}
