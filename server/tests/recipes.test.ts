import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/prisma";
import {
  createArticle,
  createClient,
  createEmployee,
  createStockItem,
  createShop,
} from "./helpers";

async function createOrderWithArticle(token: string, articleId: string, quantity = 2) {
  const client = await createClient();
  const res = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ clientId: client.id, items: [{ articleId, quantity }] });
  expect(res.status).toBe(201);
  return res.body as { id: string; reference: string };
}

describe("recettes produits d'un article", () => {
  it("enregistre puis relit la recette d'un article", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const detergent = await createStockItem({ name: "Lessive", unit: "L", quantity: 10 });

    const put = await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: detergent.id, quantity: 0.05 }] });

    expect(put.status).toBe(200);
    expect(put.body.lines).toHaveLength(1);
    expect(put.body.lines[0].quantity).toBeCloseTo(0.05);

    const get = await request(app)
      .get(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`);

    expect(get.status).toBe(200);
    expect(get.body.lines[0].stockItem.name).toBe("Lessive");
  });

  it("remplace la recette au lieu d'empiler les lignes", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const a = await createStockItem({ name: "A" });
    const b = await createStockItem({ name: "B" });

    await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: a.id, quantity: 1 }] });
    const res = await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: b.id, quantity: 2 }] });

    expect(res.status).toBe(200);
    const lines = await prisma.articleProduct.findMany({ where: { articleId: article.id } });
    expect(lines).toHaveLength(1);
    expect(lines[0].stockItemId).toBe(b.id);
  });

  it("refuse un produit d'une autre laverie", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const foreignShop = await createShop();
    const foreignItem = await prisma.stockItem.create({
      data: { name: "Lessive ailleurs", unit: "L", quantity: 5, shopId: foreignShop.id },
    });

    const res = await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: foreignItem.id, quantity: 1 }] });

    expect(res.status).toBe(400);
  });

  it("refuse un article inconnu", async () => {
    const { token } = await createEmployee();
    const item = await createStockItem();
    const res = await request(app)
      .put(`/api/articles/inconnu/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: item.id, quantity: 1 }] });
    expect(res.status).toBe(404);
  });

  it("réserve la modification de la recette à la direction", async () => {
    const { token } = await createEmployee("CAISSIER");
    const article = await createArticle();
    const item = await createStockItem();

    const res = await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: item.id, quantity: 1 }] });

    expect(res.status).toBe(403);
  });
});

describe("consommation des produits d'une commande", () => {
  it("déduit le stock, journalise une SORTIE et marque la commande", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const detergent = await createStockItem({ name: "Lessive", quantity: 10 });
    const hanger = await createStockItem({ name: "Cintre", quantity: 100 });
    await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        lines: [
          { stockItemId: detergent.id, quantity: 0.5 },
          { stockItemId: hanger.id, quantity: 1 },
        ],
      });

    const order = await createOrderWithArticle(token, article.id, 2);
    const res = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.movements).toHaveLength(2);

    const afterDetergent = await prisma.stockItem.findUnique({ where: { id: detergent.id } });
    const afterHanger = await prisma.stockItem.findUnique({ where: { id: hanger.id } });
    expect(afterDetergent?.quantity).toBeCloseTo(9);
    expect(afterHanger?.quantity).toBeCloseTo(98);
    expect(await prisma.stockMovement.count({ where: { type: "SORTIE" } })).toBe(2);
    const stored = await prisma.order.findUnique({ where: { id: order.id } });
    expect(stored?.stockConsumedAt).not.toBeNull();
  });

  it("refuse une seconde consommation", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const item = await createStockItem({ quantity: 10 });
    await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: item.id, quantity: 1 }] });
    const order = await createOrderWithArticle(token, article.id, 1);

    const first = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);
    const second = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    const after = await prisma.stockItem.findUnique({ where: { id: item.id } });
    expect(after?.quantity).toBeCloseTo(9);
  });

  it("refuse une consommation qui ferait passer le stock sous zéro", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const item = await createStockItem({ quantity: 1 });
    await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: item.id, quantity: 2 }] });
    const order = await createOrderWithArticle(token, article.id, 1);

    const res = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
    const after = await prisma.stockItem.findUnique({ where: { id: item.id } });
    expect(after?.quantity).toBeCloseTo(1);
    const stored = await prisma.order.findUnique({ where: { id: order.id } });
    expect(stored?.stockConsumedAt).toBeNull();
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it("refuse une commande sans recette définie", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const order = await createOrderWithArticle(token, article.id, 1);

    const res = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
  });

  it("refuse de consommer une commande annulée", async () => {
    const { token } = await createEmployee();
    const article = await createArticle();
    const item = await createStockItem({ quantity: 10 });
    await request(app)
      .put(`/api/articles/${article.id}/products`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ stockItemId: item.id, quantity: 1 }] });
    const order = await createOrderWithArticle(token, article.id, 1);
    await request(app)
      .patch(`/api/orders/${order.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "ANNULE" });

    const res = await request(app)
      .post(`/api/orders/${order.id}/consume`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
  });
});
