import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createArticle, createClient, createEmployee } from "./helpers";

async function createOrder(token: string, price = 1000) {
  const client = await createClient();
  const article = await createArticle({ price });
  const res = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });
  expect(res.status).toBe(201);
  return res.body as { id: string; reference: string };
}

describe("/api/cash", () => {
  it("sans session ouverte, renvoie l'état vide et les recettes du jour", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);
    await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 400, method: "ESPECES" });

    const res = await request(app)
      .get("/api/cash/current")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.session).toBeNull();
    expect(res.body.expectedCash).toBeNull();
    expect(res.body.today.byMethod.ESPECES).toBe(400);
    expect(res.body.today.count).toBe(1);
  });

  it("ouvre une caisse, rattache les paiements et calcule l'écart à la clôture", async () => {
    const { token } = await createEmployee();
    const open = await request(app)
      .post("/api/cash/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ openingFloat: 5000 });
    expect(open.status).toBe(201);

    const order = await createOrder(token, 3000);
    const cashPayment = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 3000, method: "ESPECES" });
    expect(cashPayment.status).toBe(201);
    expect(cashPayment.body.cashSessionId).toBe(open.body.id);

    const order2 = await createOrder(token, 2000);
    const cardPayment = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order2.id, amount: 2000, method: "CARTE" });
    expect(cardPayment.body.cashSessionId).toBe(open.body.id);

    const current = await request(app)
      .get("/api/cash/current")
      .set("Authorization", `Bearer ${token}`);
    expect(current.body.session.id).toBe(open.body.id);
    expect(current.body.expectedCash).toBe(8000);
    expect(current.body.sessionTotals.byMethod.ESPECES).toBe(3000);
    expect(current.body.sessionTotals.byMethod.CARTE).toBe(2000);

    const close = await request(app)
      .post("/api/cash/close")
      .set("Authorization", `Bearer ${token}`)
      .send({ countedCash: 7800, note: "Petite différence" });

    expect(close.status).toBe(200);
    expect(close.body.expectedCash).toBe(8000);
    expect(close.body.difference).toBe(-200);
    expect(close.body.session.closedAt).not.toBeNull();

    const after = await request(app)
      .get("/api/cash/current")
      .set("Authorization", `Bearer ${token}`);
    expect(after.body.session).toBeNull();
  });

  it("refuse une seconde ouverture tant que la caisse est ouverte", async () => {
    const { token } = await createEmployee();
    await request(app)
      .post("/api/cash/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ openingFloat: 0 });
    const second = await request(app)
      .post("/api/cash/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ openingFloat: 1000 });
    expect(second.status).toBe(409);
  });

  it("refuse de clôturer sans caisse ouverte", async () => {
    const { token } = await createEmployee();
    const res = await request(app)
      .post("/api/cash/close")
      .set("Authorization", `Bearer ${token}`)
      .send({ countedCash: 0 });
    expect(res.status).toBe(409);
  });

  it("un paiement hors session n'a pas de caisse", async () => {
    const { token } = await createEmployee();
    const order = await createOrder(token);
    const res = await request(app)
      .post("/api/payments")
      .set("Authorization", `Bearer ${token}`)
      .send({ orderId: order.id, amount: 1000, method: "ESPECES" });
    expect(res.status).toBe(201);
    expect(res.body.cashSessionId).toBeNull();
  });

  it("réserve l'historique des caisses à la direction", async () => {
    const { token } = await createEmployee("CAISSIER");
    const res = await request(app)
      .get("/api/cash/sessions")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("liste les caisses clôturées avec leur écart", async () => {
    const { token } = await createEmployee();
    await request(app)
      .post("/api/cash/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ openingFloat: 1000 });
    await request(app)
      .post("/api/cash/close")
      .set("Authorization", `Bearer ${token}`)
      .send({ countedCash: 950 });

    const res = await request(app)
      .get("/api/cash/sessions")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].difference).toBe(-50);
  });

  it("un caissier peut ouvrir et clôturer la caisse de sa laverie", async () => {
    const { token } = await createEmployee("CAISSIER");
    const open = await request(app)
      .post("/api/cash/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ openingFloat: 0 });
    expect(open.status).toBe(201);
    const close = await request(app)
      .post("/api/cash/close")
      .set("Authorization", `Bearer ${token}`)
      .send({ countedCash: 0 });
    expect(close.status).toBe(200);
  });
});
