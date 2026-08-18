import path from "node:path";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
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

export const app = express();

// Behind a reverse proxy (typical in production), Express needs this to see
// the real client protocol/IP — otherwise `secure` cookies never get set
// (req thinks it's plain http) and the login rate limiter keys off the
// proxy's IP instead of the real client's.
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(cors());
app.use(express.json());
app.use(cookieParser());

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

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

// Any /api/* path that fell through the routers above doesn't exist —
// respond with JSON here so it can't fall into the SPA catch-all below and
// come back as an HTML page.
app.use("/api", (_req, res) => res.status(404).json({ error: "Route introuvable" }));

// In dev, the client is served separately by Vite (proxying /api back to
// this server — see client/vite.config.ts). In production there's no Vite
// dev server, so this process serves the client's static build directly:
// one origin, one process, and (not incidentally) no cross-origin cookie
// complications for the session cookie described in CLAUDE.md.
if (process.env.NODE_ENV === "production") {
  const clientDist = path.join(__dirname, "..", "..", "client", "dist");
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

// Centralized error handler: anything passed to next(err) (e.g. a database
// error) lands here instead of Express's default HTML error page, which
// would otherwise break every frontend caller expecting JSON.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Erreur serveur" });
});
