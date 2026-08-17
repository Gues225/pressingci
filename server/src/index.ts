import "dotenv/config";
import express from "express";
import cors from "cors";
import authRouter from "./routes/auth";
import clientsRouter from "./routes/clients";
import articlesRouter from "./routes/articles";
import ordersRouter from "./routes/orders";
import paymentsRouter from "./routes/payments";
import employeesRouter from "./routes/employees";
import dashboardRouter from "./routes/dashboard";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRouter);
app.use("/api/clients", clientsRouter);
app.use("/api/articles", articlesRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/dashboard", dashboardRouter);

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Serveur pressing démarré sur http://localhost:${port}`));
