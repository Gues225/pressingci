import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/prisma";
import { createEmployee, createClient, createArticle } from "./helpers";

async function createOrder(token: string, quantity = 1, price = 1000) {
  const client = await createClient();
  const article = await createArticle({ price });
  const res = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ clientId: client.id, items: [{ articleId: article.id, quantity }] });
  return res.body as { id: string; reference: string };
}

describe("/api/payments", () => {
  it("records a payment up to the amount due", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);

    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 1000, method: "ESPECES" });

    expect(res.status).toBe(201);
    expect(res.body.amount).toBe(1000);
  });

  it("rejects a payment larger than the remaining amount due", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);

    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 1500, method: "CARTE" });

    expect(res.status).toBe(409);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(0);
  });

  it("rejects a second payment once the order is fully paid", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);

    await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 1000, method: "ESPECES" });

    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 100, method: "ESPECES" });

    expect(res.status).toBe(409);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("refuses to take money on a cancelled order", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);
    await request(app)
      .patch(`/api/orders/${order.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "ANNULE" });

    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 100, method: "MOBILE_MONEY" });

    expect(res.status).toBe(409);
  });

  it("returns 404 for an unknown order", async () => {
    const { token } = await createEmployee();
    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: "does-not-exist", amount: 100, method: "ESPECES" });
    expect(res.status).toBe(404);
  });
});
