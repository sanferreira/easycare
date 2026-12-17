import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "./storage";
import {
  FIRST_MONTH_PROMO_KEY,
  buildPromoStatusPayload,
  getFirstMonthPromoStatus,
} from "./promo";

type RegisterHelpers = {
  requireAuth: (req: Request, res: Response, next: () => void) => void;
  requireSuperAdmin: (req: Request, res: Response, next: () => void) => void;
  logAudit: (
    req: Request,
    input: {
      action: string;
      entityType: string;
      entityId?: number;
      organizationId?: number;
      message: string;
      metadata?: Record<string, unknown>;
    },
  ) => Promise<void>;
};

const patchCampaignSchema = z.object({
  active: z.boolean(),
});

export function registerPromoRoutes(app: Express, helpers: RegisterHelpers) {
  const { requireAuth, requireSuperAdmin, logAudit } = helpers;

  app.get("/api/public/promo-status", async (_req, res) => {
    try {
      const { status } = await getFirstMonthPromoStatus();
      res.json(status);
    } catch (error) {
      console.error("[promo] public status", error);
      res.status(500).json({ message: "Não foi possível carregar a promoção." });
    }
  });

  app.get("/api/admin/promo-campaigns/first-month", requireAuth, requireSuperAdmin, async (_req, res) => {
    try {
      const { campaign, status } = await getFirstMonthPromoStatus();
      res.json({
        ...status,
        id: campaign.id,
        stripeCouponId: campaign.stripeCouponId,
      });
    } catch (error) {
      console.error("[promo] admin status", error);
      res.status(500).json({ message: "Erro ao carregar campanha." });
    }
  });

  app.patch("/api/admin/promo-campaigns/first-month", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const input = patchCampaignSchema.parse(req.body);
      const current = await storage.ensurePromoCampaign(FIRST_MONTH_PROMO_KEY);
      const updates: {
        active: boolean;
        activatedAt?: Date | null;
      } = {
        active: input.active,
      };

      if (input.active && !current.active) {
        updates.activatedAt = new Date();
      }

      const updated = await storage.updatePromoCampaign(FIRST_MONTH_PROMO_KEY, updates);
      await logAudit(req, {
        action: input.active ? "promo_campaign.activated" : "promo_campaign.deactivated",
        entityType: "promo_campaign",
        entityId: updated.id,
        message: input.active
          ? `Campanha R$1 no 1º mês ativada (${updated.consumed}/${updated.limit} usadas).`
          : `Campanha R$1 no 1º mês desativada (${updated.consumed}/${updated.limit} usadas).`,
        metadata: {
          key: updated.key,
          active: updated.active,
          consumed: updated.consumed,
          reserved: updated.reserved,
          limit: updated.limit,
        },
      });

      res.json({
        ...buildPromoStatusPayload(updated),
        id: updated.id,
        stripeCouponId: updated.stripeCouponId,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Dados inválidos." });
      }
      console.error("[promo] admin patch", error);
      res.status(500).json({ message: "Erro ao atualizar campanha." });
    }
  });
}
