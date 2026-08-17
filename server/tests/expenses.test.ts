import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee } from "./helpers";

describe("/api/expenses", () => {
  it("lets CAISSIER read but not create expenses", async () => {
    const { token } = await createEmployee("CAISSIER");

    const list = await request(app).get("/api/expenses").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);

    const created = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Facture électricité", category: "Électricité", amount: 15000 });
    expect(created.status).toBe(403);
  });

  it("lets GERANT create, edit and delete an expense", async () => {
    const { token } = await createEmployee("GERANT");

    const created = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Facture électricité", category: "Électricité", amount: 15000 });
    expect(created.status).toBe(201);
    expect(created.body.employee).toBeDefined();
    const id = created.body.id;

    const updated = await request(app)
      .put(`/api/expenses/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ amount: 16000 });
    expect(updated.status).toBe(200);
    expect(updated.body.amount).toBe(16000);

    const deleted = await request(app)
      .delete(`/api/expenses/${id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(deleted.status).toBe(204);
  });

  it("rejects a category outside the fixed list", async () => {
    const { token } = await createEmployee("GERANT");
    const res = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Divers", category: "Inconnu", amount: 100 });
    expect(res.status).toBe(400);
  });

  it("allows an expense with no category", async () => {
    const { token } = await createEmployee("GERANT");
    const res = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Divers", amount: 100 });
    expect(res.status).toBe(201);
    expect(res.body.category).toBeNull();
  });

  it("filters by category", async () => {
    const { token } = await createEmployee("GERANT");
    await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Eau", category: "Eau", amount: 5000 });
    await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({ label: "Loyer", category: "Loyer", amount: 100000 });

    const res = await request(app)
      .get("/api/expenses?category=Eau")
      .set("Authorization", `Bearer ${token}`);

    expect(res.body).toHaveLength(1);
    expect(res.body[0].label).toBe("Eau");
  });
});
