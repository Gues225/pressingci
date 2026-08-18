import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createArticle } from "./helpers";

describe("/api/articles", () => {
  it("lets CAISSIER read and create articles — cashiers are allowed to manage the catalog", async () => {
    const { token } = await createEmployee("CAISSIER");

    const list = await request(app).get("/api/articles").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);

    const created = await request(app)
      .post("/api/articles")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Chemise", category: "Repassage", price: 500 });
    expect(created.status).toBe(201);
  });

  it("lets GERANT create, edit and deactivate/reactivate an article", async () => {
    const { token } = await createEmployee("GERANT");

    const created = await request(app)
      .post("/api/articles")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Chemise", category: "Repassage", price: 500 });
    expect(created.status).toBe(201);
    const id = created.body.id;

    const updated = await request(app)
      .put(`/api/articles/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ price: 600 });
    expect(updated.status).toBe(200);
    expect(updated.body.price).toBe(600);

    const deactivated = await request(app)
      .delete(`/api/articles/${id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(deactivated.status).toBe(204);

    const reactivated = await request(app)
      .put(`/api/articles/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ active: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.active).toBe(true);
  });

  it("allows creating an article with no category", async () => {
    const { token } = await createEmployee("GERANT");

    const res = await request(app)
      .post("/api/articles")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Article sans catégorie", price: 750 });

    expect(res.status).toBe(201);
    expect(res.body.category).toBeNull();
  });

  it("rejects a category outside the fixed list", async () => {
    const { token } = await createEmployee("GERANT");

    const res = await request(app)
      .post("/api/articles")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Chemise", category: "Cordonnerie", price: 500 });

    expect(res.status).toBe(400);
  });

  it("clears a category by setting it back to null", async () => {
    const { token } = await createEmployee("GERANT");
    const article = await createArticle({ category: "Lavage" });

    const res = await request(app)
      .put(`/api/articles/${article.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ category: null });

    expect(res.status).toBe(200);
    expect(res.body.category).toBeNull();
  });

  it("still lists inactive articles (frontend decides what to show)", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    await request(app)
      .delete(`/api/articles/${article.id}`)
      .set("Authorization", `Bearer ${token}`);

    const list = await request(app).get("/api/articles").set("Authorization", `Bearer ${token}`);
    expect(list.body.find((a: { id: string }) => a.id === article.id)).toMatchObject({
      active: false,
    });
  });
});
