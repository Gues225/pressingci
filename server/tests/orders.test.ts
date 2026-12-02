import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createClient, createArticle } from "./helpers";

describe("/api/orders", () => {
  it("creates an order, snapshotting the article price and generating a reference", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 500 });

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 2 }] });

    expect(res.status).toBe(201);
    expect(res.body.reference).toMatch(/^CMD-\d{4}-0001$/);
    expect(res.body.status).toBe("RECU");
    expect(res.body.items[0]).toMatchObject({ quantity: 2, unitPrice: 500 });
  });

  it("does not let a later price change affect an already-created order", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 500 });

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    await request(app)
      .put(`/api/articles/${article.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ price: 900 });

    const fetched = await request(app)
      .get(`/api/orders/${order.body.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(fetched.body.items[0].unitPrice).toBe(500);
  });

  it("edits items and due date while the order is still open", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 500 });

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    const res = await request(app)
      .put(`/api/orders/${order.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ items: [{ articleId: article.id, quantity: 5 }], dueDate: "2026-12-01T00:00:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].quantity).toBe(5);
    expect(res.body.dueDate).toBe("2026-12-01T00:00:00.000Z");
  });

  it("refuses to edit a delivered order", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle();

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    await request(app)
      .patch(`/api/orders/${order.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "LIVRE" });

    const res = await request(app)
      .put(`/api/orders/${order.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ items: [{ articleId: article.id, quantity: 2 }] });

    expect(res.status).toBe(409);
  });

  it("filters by status and search", async () => {
    const { token } = await createEmployee();
    const alice = await createClient({ name: "Alice", phone: "111" });
    const bob = await createClient({ name: "Bob", phone: "222" });
    const article = await createArticle();

    const o1 = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: alice.id, items: [{ articleId: article.id, quantity: 1 }] });
    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: bob.id, items: [{ articleId: article.id, quantity: 1 }] });

    await request(app)
      .patch(`/api/orders/${o1.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "PRET" });

    const byStatus = await request(app)
      .get("/api/orders?status=PRET")
      .set("Authorization", `Bearer ${token}`);
    expect(byStatus.body).toHaveLength(1);
    expect(byStatus.body[0].client.name).toBe("Alice");

    const bySearch = await request(app)
      .get("/api/orders?search=Bob")
      .set("Authorization", `Bearer ${token}`);
    expect(bySearch.body).toHaveLength(1);
    expect(bySearch.body[0].client.name).toBe("Bob");
  });

  it("paginates and sorts when a page param is given", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle();

    for (let i = 0; i < 3; i++) {
      await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });
    }

    const paged = await request(app)
      .get("/api/orders?page=1&pageSize=2")
      .set("Authorization", `Bearer ${token}`);
    expect(paged.body.items).toHaveLength(2);
    expect(paged.body.total).toBe(3);

    const sorted = await request(app)
      .get("/api/orders?page=1&pageSize=10&sortBy=reference&sortDir=asc")
      .set("Authorization", `Bearer ${token}`);
    const references = sorted.body.items.map((o: { reference: string }) => o.reference);
    expect(references).toEqual([...references].sort());
  });

  it("streams a PDF invoice", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 1000 });

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    const res = await request(app)
      .get(`/api/orders/${order.body.id}/invoice`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.body.length ?? res.text.length).toBeGreaterThan(0);
  });

  it("streams a PDF deposit ticket", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 1000 });

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 2 }] });

    const res = await request(app)
      .get(`/api/orders/${order.body.id}/ticket`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toContain(`${order.body.reference}-ticket.pdf`);
    expect(res.body.length ?? res.text.length).toBeGreaterThan(0);
  });

  it("refuses to reopen a delivered order (rejects the PUT-lock bypass)", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle();

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    const delivered = await request(app)
      .patch(`/api/orders/${order.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "LIVRE" });
    expect(delivered.status).toBe(200);

    for (const status of ["RECU", "EN_TRAITEMENT", "PRET", "ANNULE"]) {
      const reopened = await request(app)
        .patch(`/api/orders/${order.body.id}/status`)
        .set("Authorization", `Bearer ${token}`)
        .send({ status });
      expect(reopened.status).toBe(409);
    }

    // And the lines really are still locked.
    const edited = await request(app)
      .put(`/api/orders/${order.body.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ items: [{ articleId: article.id, quantity: 9 }] });
    expect(edited.status).toBe(409);
  });

  it("refuses to reopen a cancelled order", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle();

    const order = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    await request(app)
      .patch(`/api/orders/${order.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "ANNULE" });

    const reopened = await request(app)
      .patch(`/api/orders/${order.body.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "RECU" });
    expect(reopened.status).toBe(409);
  });

  it("rejects a pageSize that isn't a positive number", async () => {
    const { token } = await createEmployee();
    const res = await request(app)
      .get("/api/orders?page=1&pageSize=-5")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.pageSize).toBeGreaterThan(0);
  });
});
