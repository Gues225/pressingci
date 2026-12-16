import path from "node:path";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import authRouter from "./routes/auth";
import clientsRouter from "./routes/clients";
import articlesRouter from "./routes/articles";
import ordersRouter from "./routes/orders";
import paymentsRouter from "./routes/payments";
import employeesRouter from "./routes/employees";
import dashboardRouter from "./routes/dashboard";
import stockRouter from "./routes/stock";
import expensesRouter from "./routes/expenses";
import activityRouter from "./routes/activity";
import shopsRouter from "./routes/shops";
import cashRouter from "./routes/cash";

export const app = express();

// Behind a reverse proxy (typical in production), Express needs this to see
// the real client protocol/IP — otherwise `secure` cookies never get set
// (req thinks it's plain http) and the login rate limiter keys off the
// proxy's IP instead of the real client's. TRUST_PROXY lets a deployment
// state its exact topology instead of blindly trusting one hop; leaving it
// unset outside production trusts no proxy at all (no spoofable X-Forwarded-For).
const trustProxySetting = process.env.TRUST_PROXY
  ? Number(process.env.TRUST_PROXY)
  : process.env.NODE_ENV === "production"
    ? 1
    : false;
if (trustProxySetting !== false) {
  app.set("trust proxy", trustProxySetting);
}

// Security headers. The SPA needs 'unsafe-inline' for styles only (React
// style attributes and the dashboard bar heights); scripts are all external
// files emitted by Vite, so script-src stays strict.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
      },
    },
    hsts:
      process.env.NODE_ENV === "production"
        ? { maxAge: 15552000, includeSubDomains: true }
        : false,
    // Align the legacy header with the CSP directive instead of leaving
    // helmet's SAMEORIGIN default (which would still allow same-origin frames).
    frameguard: { action: "deny" },
  })
);

// The browser app is same-origin in both dev (Vite proxy) and prod (Express
// serves client/dist), so no CORS header is emitted by default. Set
// CORS_ORIGINS (comma-separated) only for a deliberate external API client.
const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : false }));

// Explicit cap: without it body-parser accepts 100kb by default (which is
// fine) but the limit is invisible in the code. A JSON API never needs more.
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Coarse global throttle so a single client can't hammer the API (exports,
// PDF generation, dashboard aggregates) the way it could before. The login
// route keeps its own stricter limiter on top of this.
const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de requêtes, réessayez dans quelques instants." },
  // The in-memory counter isn't reset by the per-test DB truncation, so a
  // full vitest run would trip it. Same rationale as the login limiter.
  skip: () => process.env.NODE_ENV === "test",
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.use("/api", apiLimiter);

app.use("/api/auth", authRouter);
app.use("/api/clients", clientsRouter);
app.use("/api/articles", articlesRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/stock", stockRouter);
app.use("/api/expenses", expensesRouter);
app.use("/api/activity", activityRouter);
app.use("/api/shops", shopsRouter);
app.use("/api/cash", cashRouter);

// Any /api/* path that fell through the routers above doesn't exist —
// respond with JSON here so it can't fall into the SPA catch-all below and
// come back as an HTML page.
app.use("/api", (_req, res) => res.status(404).json({ error: "Route introuvable" }));

// In dev, the client is served separately by Vite (proxying /api back to
// this server — see client/vite.config.ts). In production there's no Vite
// dev server, so this process serves the client's static build directly:
// one origin, one process, and (not incidentally) no cross-origin cookie
// complications for the session cookie described in CLAUDE.md.
// On Vercel the SPA is served by the platform's static layer (see root
// vercel.json), not by this process: the function bundle does not contain
// client/dist. Everywhere else (bare Node / the legacy container) Express
// still serves it so dev and self-hosted production stay one origin.
if (process.env.NODE_ENV === "production" && !process.env.VERCEL) {
  const clientDist = path.join(__dirname, "..", "..", "client", "dist");
  app.use(
    express.static(clientDist, {
      dotfiles: "deny",
      index: "index.html",
    })
  );
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

// Centralized error handler: anything passed to next(err) (e.g. a database
// error) lands here instead of Express's default HTML error page, which
// would otherwise break every frontend caller expecting JSON.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  // body-parser tags its own failures (malformed JSON = 400, oversized body
  // = 413). Preserve those instead of reporting a client mistake as a 500.
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  if (status && status >= 400 && status < 500) {
    const message = status === 413 ? "Corps de requête trop volumineux" : "Requête invalide";
    return res.status(status).json({ error: message });
  }
  res.status(500).json({ error: "Erreur serveur" });
});
