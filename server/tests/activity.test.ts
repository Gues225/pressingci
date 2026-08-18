import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createClient } from "./helpers";

describe("/api/activity", () => {
  it("is admin-only", async () => {
    const gerant = await createEmployee("GERANT");
    const caissier = await createEmployee("CAISSIER");
    for (const { token } of [gerant, caissier]) {
      const res = await request(app).get("/api/activity").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });

  it("logs a successful and a failed login", async () => {
    const { token, employee, password } = await createEmployee("ADMIN");

    await request(app).post("/api/auth/login").send({ email: employee.email, password });
    await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password: "definitely-wrong" });

    const res = await request(app)
      .get("/api/activity?entityType=Auth")
      .set("Authorization", `Bearer ${token}`);

    const actions = res.body.items.map((e: { action: string }) => e.action);
    expect(actions).toContain("LOGIN_SUCCESS");
    expect(actions).toContain("LOGIN_FAILED");
  });

  it("logs client creation with the client's name in details", async () => {
    const { token } = await createEmployee("ADMIN");

    await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Fatou Diop", phone: "771234567" });

    const res = await request(app)
      .get("/api/activity?entityType=Client")
      .set("Authorization", `Bearer ${token}`);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ action: "CLIENT_CREATED", entityType: "Client" });
    expect(res.body.items[0].details).toContain("Fatou Diop");
    expect(res.body.items[0].employee.name).toBeTruthy();
  });

  it("logs an order status change with the old and new status", async () => {
    const { token } = await createEmployee("ADMIN");
    const client = await createClient();
    const article = (
      await request(app)
        .post("/api/articles")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Chemise", price: 500 })
    ).body;
    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    await request(app)
      .patch(`/api/orders/${order.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "PRET" });

    const res = await request(app)
      .get("/api/activity?entityType=Order")
      .set("Authorization", `Bearer ${token}`);

    const statusChange = res.body.items.find(
      (e: { action: string }) => e.action === "ORDER_STATUS_CHANGED"
    );
    expect(statusChange.details).toContain("RECU");
    expect(statusChange.details).toContain("PRET");
  });

  it("paginates results", async () => {
    const { token } = await createEmployee("ADMIN");
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post("/api/clients")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: `Client ${i}`, phone: `06${i}` });
    }

    const res = await request(app)
      .get("/api/activity?entityType=Client&page=1&pageSize=2")
      .set("Authorization", `Bearer ${token}`);

    expect(res.body.items).toHaveLength(2);
    expect(res.body.total).toBe(5);
  });
});
