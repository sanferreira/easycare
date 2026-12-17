import type { Express, Request, Response } from "express";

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

function clientIp(req: Request): string {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)[0];
  const realIp = String(req.headers["x-real-ip"] ?? "").trim();
  const raw = forwarded || realIp || req.ip || req.socket.remoteAddress || "";
  return String(raw).replace(/^::ffff:/, "").slice(0, 64);
}

export function registerCaduProxy(app: Express): void {
  app.use("/api/cadu", async (req: Request, res: Response) => {
    const upstream = caduUpstream();
    const target = `${upstream}/api/cadu${req.url}`;

    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "X-Forwarded-For": clientIp(req),
        "X-Real-IP": clientIp(req),
      };
      if (req.headers["user-agent"]) {
        headers["User-Agent"] = String(req.headers["user-agent"]);
      }
      if (req.headers["content-type"]) {
        headers["Content-Type"] = String(req.headers["content-type"]);
      }

      const init: RequestInit = {
        method: req.method,
        headers,
      };

      if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
        init.body = JSON.stringify(req.body ?? {});
        headers["Content-Type"] = headers["Content-Type"] || "application/json";
      }

      const response = await fetch(target, init);
      const text = await response.text();
      const contentType = response.headers.get("content-type");
      if (contentType) res.setHeader("Content-Type", contentType);
      res.status(response.status).send(text);
    } catch (error) {
      console.error("[cadu-proxy]", error);
      res.status(502).json({
        error: "Cadu indisponível no momento. Tente de novo ou fale no WhatsApp.",
        supportWhatsapp: "https://wa.me/551941414404",
      });
    }
  });
}
