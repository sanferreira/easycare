import "./load-env";
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import helmet from "helmet";
import { ensureDatabaseCompatibility } from "./db";
import { csrfOriginGuard } from "./csrf";

if (!process.env.TZ) {
  process.env.TZ = "America/Sao_Paulo";
}

const app = express();
const httpServer = createServer(app);

app.disable("x-powered-by");
app.set("etag", false);
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(
  helmet({
    // CSP básica: bloqueia object/embed e restringe base; scripts same-origin.
    // Mantém flexível para Vite/assets sem quebrar a UI atual.
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://js.stripe.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https:", "wss:", "ws:"],
        frameSrc: [
          "'self'",
          "https://js.stripe.com",
          "https://hooks.stripe.com",
          "https://checkout.stripe.com",
          "https://*.stripe.com",
        ],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        formAction: ["'self'", "https://checkout.stripe.com", "https://hooks.stripe.com", "https://*.stripe.com"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);

const stripeWebhookPath = "/api/stripe/webhook";
const isLargeJsonUploadPath = (path: string) =>
  /\/documents(?:\/|$)/.test(path)
  || path.includes("/patient-documents")
  || path.includes("/staff-documents");

app.use(stripeWebhookPath, express.raw({ type: "application/json", limit: "2mb" }));
app.use((req, res, next) => {
  if (req.path === stripeWebhookPath) return next();
  // Limite padrão baixo; uploads de documentos mantêm 25mb.
  const limit = isLargeJsonUploadPath(req.path) ? "25mb" : "256kb";
  return express.json({ limit })(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: "256kb" }));
app.use(csrfOriginGuard);

app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      const logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      log(logLine);
    }
  });

  next();
});

(async () => {
  await ensureDatabaseCompatibility();
  await registerRoutes(httpServer, app);
  const { startWebPushNotificationWorker } = await import("./web-push");
  startWebPushNotificationWorker();
  const { startWhatsappNotificationWorker } = await import("./whatsapp");
  startWhatsappNotificationWorker();
  const { startMedicationNotificationWorker } = await import("./medication-notifications");
  startMedicationNotificationWorker();
  const { startTrialReminderWorker } = await import("./trial-reminders");
  startTrialReminderWorker();
  const { startCommercialDigestWorker } = await import("./commercial-digest");
  startCommercialDigestWorker();
  const { startPromoReservationWorker } = await import("./promo-reservation-worker");
  startPromoReservationWorker();

  // Redirect curto do Checkout Stripe (registrado aqui para não perder no fallback SPA/API 404).
  app.get("/api/public/checkout-redirect", async (req, res) => {
    try {
      const sessionId = String(req.query.session || "").trim();
      if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
        return res.status(400).type("html").send("<h1>Link inválido</h1><p>Peça um novo link de pagamento ao EasyCare.</p>");
      }
      const Stripe = (await import("stripe")).default;
      const secret = process.env.STRIPE_SECRET_KEY?.trim();
      if (!secret) {
        return res.status(500).type("html").send("<h1>Stripe não configurada</h1>");
      }
      const stripe = new Stripe(secret);
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (!session.url || session.status !== "open") {
        return res.status(410).type("html").send("<h1>Checkout expirado</h1><p>Este link já foi usado ou expirou. Peça um novo ao EasyCare.</p>");
      }
      return res.redirect(303, session.url);
    } catch (error) {
      console.error("[billing] checkout-redirect", error);
      return res.status(500).type("html").send("<h1>Não foi possível abrir o pagamento</h1>");
    }
  });

  // Keep API failures in JSON (avoid Vite HTML fallback on unknown API routes in development).
  app.use((req, res, next) => {
    if (!req.path.startsWith("/api")) return next();
    if (res.headersSent) return next();
    res.status(404).json({ message: `Rota API não encontrada: ${req.method} ${req.originalUrl}` });
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const rawMessage = err.message || "Internal Server Error";
    // Não vaza detalhes internos (SQL/Stripe/stack) em 5xx.
    const message = status >= 500 ? "Erro interno do servidor." : rawMessage;

    res.status(status).json({ message });
    console.error(err);
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  // Em desenvolvimento, preferir localhost para não expor o Vite na rede local.
  const listenHost =
    process.env.LISTEN_HOST
    || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  httpServer.listen(port, listenHost, () => {
    log(`serving on ${listenHost}:${port}`);
    log("commercial hub: GET /api/organizations/:id/commercial");
  });
})();
