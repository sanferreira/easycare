import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "./storage";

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

export function normalizeReferralCode(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .slice(0, 40);
}

const createPartnerSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  code: z.string().trim().min(2, "Informe o código.").max(40),
  notes: z.string().trim().max(2000).optional().nullable(),
  active: z.boolean().optional().default(true),
});

const updatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  active: z.boolean().optional(),
});

export function registerReferralRoutes(app: Express, helpers: RegisterHelpers) {
  const { requireAuth, requireSuperAdmin, logAudit } = helpers;

  app.get("/api/admin/referral-partners", requireAuth, requireSuperAdmin, async (_req, res) => {
    try {
      const partners = await storage.listReferralPartners();
      res.json(partners);
    } catch (error) {
      console.error("[referral] list", error);
      res.status(500).json({ message: "Erro ao listar influenciadores." });
    }
  });

  app.get("/api/admin/referral-partners/:id", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Influenciador inválido." });
      }
      const partner = await storage.getReferralPartner(id);
      if (!partner) return res.status(404).json({ message: "Influenciador não encontrado." });
      const organizations = await storage.getOrganizationsByReferralPartner(id);
      res.json({
        ...partner,
        signupCount: organizations.length,
        organizations: organizations.map((org) => ({
          id: org.id,
          name: org.name,
          cnpj: org.cnpj,
          email: org.email,
          phone: org.phone,
          status: org.status,
          lifecycleStage: org.lifecycleStage,
          referralCode: org.referralCode,
          createdAt: org.createdAt,
        })),
      });
    } catch (error) {
      console.error("[referral] detail", error);
      res.status(500).json({ message: "Erro ao carregar influenciador." });
    }
  });

  app.post("/api/admin/referral-partners", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const input = createPartnerSchema.parse(req.body);
      const code = normalizeReferralCode(input.code);
      if (code.length < 2) {
        return res.status(400).json({ message: "Código inválido. Use letras, números, ponto, hífen ou underline." });
      }
      const existing = await storage.getReferralPartnerByCode(code);
      if (existing) {
        return res.status(409).json({ message: "Já existe um influenciador com este código." });
      }
      const partner = await storage.createReferralPartner({
        name: input.name.trim(),
        code,
        notes: input.notes?.trim() || null,
        active: input.active !== false,
      });
      await logAudit(req, {
        action: "referral_partner.created",
        entityType: "referral_partner",
        entityId: partner.id,
        message: `Influenciador ${partner.name} (${partner.code}) criado.`,
      });
      res.status(201).json({ ...partner, signupCount: 0 });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Dados inválidos." });
      }
      console.error("[referral] create", error);
      res.status(500).json({ message: "Erro ao criar influenciador." });
    }
  });

  app.patch("/api/admin/referral-partners/:id", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Influenciador inválido." });
      }
      const existing = await storage.getReferralPartner(id);
      if (!existing) return res.status(404).json({ message: "Influenciador não encontrado." });

      const input = updatePartnerSchema.parse(req.body);
      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name.trim();
      if (input.notes !== undefined) updates.notes = input.notes?.trim() || null;
      if (input.active !== undefined) updates.active = input.active;

      const partner = await storage.updateReferralPartner(id, updates as any);
      await logAudit(req, {
        action: "referral_partner.updated",
        entityType: "referral_partner",
        entityId: partner.id,
        message: `Influenciador ${partner.name} (${partner.code}) atualizado.`,
        metadata: { fields: Object.keys(updates) },
      });
      const organizations = await storage.getOrganizationsByReferralPartner(id);
      res.json({ ...partner, signupCount: organizations.length });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0]?.message || "Dados inválidos." });
      }
      console.error("[referral] update", error);
      res.status(500).json({ message: "Erro ao atualizar influenciador." });
    }
  });
}
