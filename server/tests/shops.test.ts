import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/prisma";
import {
  createEmployee,
  createEmployeeInShop,
  createClient,
  createArticle,
  createShop,
  getTestShop,
  TEST_SHOP_ID,
} from "./helpers";

describe("/api/shops", () => {
  it("lets the owner list and create laveries", async () => {
    const { token } = await createEmployee("ADMIN");

    const created = await request(app)
      .post("/api/shops")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Laverie Cocody", address: "Rue des Jardins", phone: "2722000000" });

    expect(created.status).toBe(201);
    expect(created.body.name).toBe("Laverie Cocody");

    const list = await request(app).get("/api/shops").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.map((s: { name: string }) => s.name)).toContain("Laverie Cocody");
  });

  it("forbids gérants and caissiers from managing laveries", async () => {
    const gerant = await createEmployee("GERANT");
    const caissier = await createEmployee("CAISSIER");

    for (const token of [gerant.token, caissier.token]) {
      const list = await request(app).get("/api/shops").set("Authorization", `Bearer ${token}`);
      expect(list.status).toBe(403);
      const create = await request(app)
        .post("/api/shops")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Laverie pirate" });
      expect(create.status).toBe(403);
    }
  });

  it("refuses to deactivate the last active laverie", async () => {
    const { token } = await createEmployee("ADMIN");
    const shop = await getTestShop();

    const res = await request(app)
      .put(`/api/shops/${shop.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ active: false });

    expect(res.status).toBe(409);
    const still = await prisma.shop.findUnique({ where: { id: shop.id } });
    expect(still?.active).toBe(true);
  });

  it("allows deactivating a laverie when another one stays active", async () => {
    const { token } = await createEmployee("ADMIN");
    const second = await createShop();

    const res = await request(app)
      .put(`/api/shops/${second.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ active: false });

    expect(res.status).toBe(200);
    expect(res.body.active).toBe(false);
  });
});

describe("multi-laverie isolation", () => {
  it("never leaks one laverie's clients into another", async () => {
    await getTestShop();
    const other = await createShop();
    const gerantA = await createEmployeeInShop(TEST_SHOP_ID, "GERANT");
    const gerantB = await createEmployeeInShop(other.id, "GERANT");

    await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${gerantA.token}`)
      .send({ name: "Cliente A", phone: "0101" });
    await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${gerantB.token}`)
      .send({ name: "Cliente B", phone: "0102" });

    const listA = await request(app)
      .get("/api/clients")
      .set("Authorization", `Bearer ${gerantA.token}`);
    const listB = await request(app)
      .get("/api/clients")
      .set("Authorization", `Bearer ${gerantB.token}`);

    expect(listA.body.map((c: { name: string }) => c.name)).toEqual(["Cliente A"]);
    expect(listB.body.map((c: { name: string }) => c.name)).toEqual(["Cliente B"]);
  });

  it("hides another laverie's client by id (no id-guessing leak)", async () => {
    const other = await createShop();
    const gerantB = await createEmployeeInShop(other.id, "GERANT");
    const foreign = await createClient();

    const res = await request(app)
      .get(`/api/clients/${foreign.id}`)
      .set("Authorization", `Bearer ${gerantB.token}`);

    expect(res.status).toBe(404);
  });

  it("ignores an X-Shop-Id override sent by a non-owner", async () => {
    const other = await createShop();
    const gerantB = await createEmployeeInShop(other.id, "GERANT");
    const foreign = await createClient();

    const res = await request(app)
      .get(`/api/clients/${foreign.id}`)
      .set("Authorization", `Bearer ${gerantB.token}`)
      .set("X-Shop-Id", TEST_SHOP_ID);

    expect(res.status).toBe(404);
  });

  it("files an owner's write under the selected laverie", async () => {
    const { token } = await createEmployee("ADMIN");
    const second = await createShop();

    const created = await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Shop-Id", second.id)
      .send({ name: "Client filiale", phone: "0700" });

    expect(created.status).toBe(201);
    expect(created.body.shopId).toBe(second.id);

    const scoped = await request(app)
      .get("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Shop-Id", second.id);
    expect(scoped.body.map((c: { name: string }) => c.name)).toEqual(["Client filiale"]);

    const unscoped = await request(app).get("/api/clients").set("Authorization", `Bearer ${token}`);
    expect(unscoped.body).toHaveLength(1);
  });

  it("allows the same phone number in two different laveries", async () => {
    const other = await createShop();
    const { token } = await createEmployee("ADMIN");

    const first = await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Shop-Id", TEST_SHOP_ID)
      .send({ name: "Doublon", phone: "5555" });
    const second = await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Shop-Id", other.id)
      .send({ name: "Doublon", phone: "5555" });
    const conflict = await request(app)
      .post("/api/clients")
      .set("Authorization", `Bearer ${token}`)
      .set("X-Shop-Id", other.id)
      .send({ name: "Doublon bis", phone: "5555" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(conflict.status).toBe(409);
  });

  it("numbers order references per laverie", async () => {
    const other = await createShop();
    const { token } = await createEmployee("ADMIN");
    const shopA = await getTestShop();

    const createOrderIn = async (shopId: string, phone: string) => {
      const client = await prisma.client.create({
        data: { name: "C", phone, shopId },
      });
      // The catalog is per laverie too: pricing an order with another shop's
      // article is refused, so create this shop's own article.
      const article = await prisma.article.create({
        data: { name: "Chemise", price: 1000, shopId },
      });
      const res = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .set("X-Shop-Id", shopId)
        .send({ clientId: client.id, items: [{ articleId: article.id, quantity: 1 }] });
      return res;
    };

    const a = await createOrderIn(shopA.id, "0800");
    const b = await createOrderIn(other.id, "0801");

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.reference).toMatch(/-0001$/);
    expect(b.body.reference).toMatch(/-0001$/);
  });

  it("keeps a gérant out of another laverie's dashboard figures", async () => {
    const other = await createShop();
    const gerantB = await createEmployeeInShop(other.id, "GERANT");
    await createClient();

    const res = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${gerantB.token}`);

    expect(res.status).toBe(200);
    expect(res.body.totalClients).toBe(0);
  });
});

describe("/api/employees/:id/shop", () => {
  it("moves an employee to another laverie and applies it immediately", async () => {
    const { token } = await createEmployee("ADMIN");
    const other = await createShop();
    const caissier = await createEmployeeInShop(TEST_SHOP_ID, "CAISSIER");

    const moved = await request(app)
      .put(`/api/employees/${caissier.employee.id}/shop`)
      .set("Authorization", `Bearer ${token}`)
      .send({ shopId: other.id });

    expect(moved.status).toBe(200);
    expect(moved.body.shopId).toBe(other.id);

    // Same token, no re-login: the scope is re-read from the DB each request.
    const before = await createClient();
    const visible = await request(app)
      .get("/api/clients")
      .set("Authorization", `Bearer ${caissier.token}`);
    expect(visible.status).toBe(200);
    expect(visible.body.map((c: { id: string }) => c.id)).not.toContain(before.id);
  });

  it("refuses to leave a gérant without a laverie", async () => {
    const { token } = await createEmployee("ADMIN");
    const gerant = await createEmployee("GERANT");

    const res = await request(app)
      .put(`/api/employees/${gerant.employee.id}/shop`)
      .set("Authorization", `Bearer ${token}`)
      .send({ shopId: null });

    expect(res.status).toBe(400);
  });
});
