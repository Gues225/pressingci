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

export const app = express();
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
