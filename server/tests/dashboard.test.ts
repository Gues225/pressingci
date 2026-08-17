import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createStockItem } from "./helpers";

describe("GET /api/dashboard/summary", () => {
  it("buckets today's/this month's expenses by local calendar day, not UTC", async () => {
    const { token } = await createEmployee();

    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const lastMonth = new Date(now);
    lastMonth.setMonth(lastMonth.getMonth() - 1);

    await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Aujourd'hui", amount: 100, date: now.toISOString() });
    await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Hier", amount: 200, date: yesterday.toISOString() });
    await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Le mois dernier", amount: 400, date: lastMonth.toISOString() });

    const res = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.todayExpenses).toBe(100);
    expect(res.body.monthExpenses).toBe(300);
  });

  it("counts active items at or below their threshold as low stock, ignoring inactive ones", async () => {
    const { token } = await createEmployee();
    await createStockItem({ quantity: 1, minThreshold: 5 });
    await createStockItem({ quantity: 10, minThreshold: 5 });
    const inactiveLow = await createStockItem({ quantity: 0, minThreshold: 5 });
    await request(app)
      .put(`/api/stock/${inactiveLow.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ active: false });

    const res = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${token}`);

    expect(res.body.lowStockCount).toBe(1);
  });

  it("last day of the 7-day revenue chart is today, not yesterday", async () => {
    const { token } = await createEmployee();
    const res = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${token}`);

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;

    expect(res.body.revenueByDay).toHaveLength(7);
    expect(res.body.revenueByDay.at(-1).date).toBe(todayKey);
  });
});
