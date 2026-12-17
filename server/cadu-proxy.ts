import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";

function caduUpstream(): string {
  // Preferir localhost quando Karina roda no mesmo servidor (evita hairpin/CORS).
  return String(
    process.env.CADU_UPSTREAM_URL ||
      process.env.CADU_API_URL ||
      "http://127.0.0.1:3000",
  )
    .trim()
    .replace(/\/+$/, "");
}

/** Paths permitidos no upstream Cadu (sem path traversal). */
const CADU_PATH_ALLOWLIST = /^\/session(?:\/[A-Za-z0-9_-]+(?:\/messages)?)?\/?$/;

const CADU_MAX_BODY_CHARS = 8_000;

const caduRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: { error: "Muitas requisições ao Cadu. Tente novamente em alguns minutos." },
});

const caduPostRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  message: { error: "Muitas mensagens ao Cadu. Tente novamente em alguns minutos." },
});

function collectAllowedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) {
    try {
      hosts.add(new URL(configured).host.toLowerCase());
    } catch {
      // ignore
    }
  }
  const requestHost = req.get("host")?.trim().toLowerCase();
  if (requestHost) hosts.add(requestHost);
  hosts.add("localhost:5000");
  hosts.add("127.0.0.1:5000");
  return hosts;
}

function assertAllowedCaduOrigin(req: Request, res: Response): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const secFetchSite = String(req.get("sec-fetch-site") || "").toLowerCase();
  if (secFetchSite === "cross-site") {
    res.status(403).json({ error: "Requisição cross-site bloqueada." });
    return false;
  }

  const origin = req.get("origin");
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (!collectAllowedHosts(req).has(originHost)) {
      res.status(403).json({ error: "Origin não permitido." });
      return false;
    }
  } catch {
    res.status(403).json({ error: "Origin inválido." });
    return false;
  }
  return true;
}

function sanitizeCaduPath(rawUrl: string): string | null {
  // req.url inclui query string; separamos e validamos só o pathname.
  const pathOnly = String(rawUrl || "/").split("?")[0] || "/";
  if (pathOnly.includes("..") || pathOnly.includes("%2e") || pathOnly.includes("%2E")) {
    return null;
  }
  let decoded = pathOnly;
  try {
    decoded = decodeURIComponent(pathOnly);
  } catch {
    return null;
  }
  if (decoded.includes("..")) return null;
  const normalized = decoded.startsWith("/") ? decoded : `/${decoded}`;
  if (!CADU_PATH_ALLOWLIST.test(normalized)) return null;
  return normalized.replace(/\/+$/, "") || "/session";
}

export function registerCaduProxy(app: Express): void {
  app.use(
    "/api/cadu",
    caduRateLimiter,
    (req, res, next) => {
      if (req.method.toUpperCase() === "POST") return caduPostRateLimiter(req, res, next);
      return next();
    },
    async (req: Request, res: Response) => {
      if (!assertAllowedCaduOrigin(req, res)) return;

      const safePath = sanitizeCaduPath(req.url || "/");
      if (!safePath) {
        return res.status(400).json({ error: "Caminho Cadu inválido." });
      }

      const method = req.method.toUpperCase();
      if (!["GET", "HEAD", "POST", "OPTIONS"].includes(method)) {
        return res.status(405).json({ error: "Método não permitido." });
      }

      if (method === "OPTIONS") {
        return res.status(204).end();
      }

      if (method === "POST") {
        const serialized = JSON.stringify(req.body ?? {});
        if (serialized.length > CADU_MAX_BODY_CHARS) {
          return res.status(413).json({ error: "Mensagem muito longa." });
        }
      }

      const upstream = caduUpstream();
      const target = `${upstream}/api/cadu${safePath}`;

      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          // Usa o IP resolvido pelo Express (trust proxy), nunca headers spoofáveis do cliente.
          "X-Forwarded-For": String(req.ip || "").replace(/^::ffff:/, "").slice(0, 64),
          "X-Real-IP": String(req.ip || "").replace(/^::ffff:/, "").slice(0, 64),
        };
        if (req.headers["user-agent"]) {
          headers["User-Agent"] = String(req.headers["user-agent"]).slice(0, 512);
        }

        const init: RequestInit = {
          method,
          headers,
        };

        if (method === "POST") {
          init.body = JSON.stringify(req.body ?? {});
          headers["Content-Type"] = "application/json";
        }

        const response = await fetch(target, init);
        const text = await response.text();
        // Força JSON para evitar XSS refletido se o upstream devolver HTML.
        const upstreamType = response.headers.get("content-type") || "";
        if (upstreamType.includes("application/json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
        } else {
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
        }
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.status(response.status).send(text);
      } catch (error) {
        console.error("[cadu-proxy]", error);
        res.status(502).json({
          error: "Cadu indisponível no momento. Tente de novo ou fale no WhatsApp.",
          supportWhatsapp: "https://wa.me/551941414404",
        });
      }
    },
  );
}
