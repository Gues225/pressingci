import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createClient, createArticle } from "./helpers";

describe("/api/clients", () => {
  it("rejects requests without a token", async () => {
    const res = await request(app).get("/api/clients");
    expect(res.status).toBe(401);
  });

  it("creates and lists a client", async () => {
    const { token } = await createEmployee();

    const created = await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Fatou Diop", phone: "771234567" });
    expect(created.status).toBe(201);

    const list = await request(app).get("/api/clients").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ name: "Fatou Diop", phone: "771234567" });
  });

  it("updates a client", async () => {
    const { token } = await createEmployee();
    const client = await createClient({ name: "Old Name" });

    const res = await request(app)
      .put(`/api/clients/${client.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "New Name" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("New Name");
  });

  it("deletes a client with no orders", async () => {
    const { token } = await createEmployee();
    const client = await createClient();

    const res = await request(app)
      .delete(`/api/clients/${client.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(204);
  });

  it("refuses to delete a client that has orders", async () => {
    const { token } = await createEmployee();
    const client = await createClient();
    const article = await createArticle({ price: 500 });

    await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });

    const res = await request(app)
      .delete(`/api/clients/${client.id}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
  });
});
