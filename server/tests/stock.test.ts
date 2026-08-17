import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, createStockItem } from "./helpers";

describe("/api/stock", () => {
  it("lets CAISSIER read but not create stock items", async () => {
    const { token } = await createEmployee("CAISSIER");

    const list = await request(app).get("/api/stock").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);

    const created = await request(app)
      .post("/api/stock")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Lessive", unit: "litre" });
    expect(created.status).toBe(403);
  });

  it("lets GERANT create a stock item with a default quantity of 0", async () => {
    const { token } = await createEmployee("GERANT");

    const res = await request(app)
      .post("/api/stock")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Lessive", unit: "litre", minThreshold: 5 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Lessive", unit: "litre", quantity: 0, minThreshold: 5 });
  });

  it("increases quantity on an ENTREE movement", async () => {
    const { token } = await createEmployee("GERANT");
    const item = await createStockItem({ quantity: 10 });

    const res = await request(app)
      .post(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "ENTREE", quantity: 5, note: "Livraison" });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(15);
  });

  it("decreases quantity on a SORTIE movement", async () => {
    const { token } = await createEmployee("GERANT");
    const item = await createStockItem({ quantity: 10 });

    const res = await request(app)
      .post(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "SORTIE", quantity: 4 });

    expect(res.status).toBe(201);
    expect(res.body.quantity).toBe(6);
  });

  it("refuses a SORTIE larger than the available quantity", async () => {
    const { token } = await createEmployee("GERANT");
    const item = await createStockItem({ quantity: 3 });

    const res = await request(app)
      .post(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "SORTIE", quantity: 10 });

    expect(res.status).toBe(400);

    const unchanged = await request(app)
      .get("/api/stock")
      .set("Authorization", `Bearer ${token}`);
    expect(unchanged.body.find((i: { id: string }) => i.id === item.id).quantity).toBe(3);
  });

  it("records movement history for an item", async () => {
    const { token } = await createEmployee("GERANT");
    const item = await createStockItem({ quantity: 10 });

    await request(app)
      .post(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "ENTREE", quantity: 5 });
    await request(app)
      .post(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ type: "SORTIE", quantity: 2 });

    const history = await request(app)
      .get(`/api/stock/${item.id}/movements`)
      .set("Authorization", `Bearer ${token}`);

    expect(history.body).toHaveLength(2);
    expect(history.body[0].type).toBe("SORTIE");
    expect(history.body[1].type).toBe("ENTREE");
  });
});
