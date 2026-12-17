import type { NextFunction, Request, Response } from "express";

function isMutatingMethod(method: string): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

function isExemptPath(path: string): boolean {
  // Webhooks e integrações machine-to-machine (auth própria).
  if (path === "/api/stripe/webhook") return true;
  if (path.startsWith("/api/public/karina/")) return true;
  return false;
}

function collectAllowedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) {
    try {
      hosts.add(new URL(configured).host.toLowerCase());
    } catch {
      // ignore invalid APP_PUBLIC_URL
    }
  }
  const requestHost = req.get("host")?.trim().toLowerCase();
  if (requestHost) hosts.add(requestHost);
  // Dev local
  hosts.add("localhost:5000");
  hosts.add("127.0.0.1:5000");
  return hosts;
}

/**
 * Proteção CSRF para APIs cookie-based:
 * - Bloqueia Sec-Fetch-Site: cross-site
 * - Se Origin estiver presente, exige host permitido
 */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (!isMutatingMethod(req.method) || isExemptPath(req.path)) {
    return next();
  }

  const secFetchSite = String(req.get("sec-fetch-site") || "").toLowerCase();
  if (secFetchSite === "cross-site") {
    return res.status(403).json({ message: "Requisição cross-site bloqueada." });
  }

  const origin = req.get("origin");
  if (!origin) {
    // Clientes same-site antigos / curl sem Origin — permitir.
    return next();
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const allowed = collectAllowedHosts(req);
    if (!allowed.has(originHost)) {
      return res.status(403).json({ message: "Origin não permitido." });
    }
  } catch {
    return res.status(403).json({ message: "Origin inválido." });
  }

  return next();
}
