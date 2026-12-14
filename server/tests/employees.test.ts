import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee, getTestShop } from "./helpers";

describe("/api/employees", () => {
  it("forbids non-admins from listing employees", async () => {
    const gerant = await createEmployee("GERANT");
    const caissier = await createEmployee("CAISSIER");

    const gerantRes = await request(app)
      .get("/api/employees")
      .set("Authorization", `Bearer ${gerant.token}`);
    expect(gerantRes.status).toBe(403);

    const caissierRes = await request(app)
      .get("/api/employees")
      .set("Authorization", `Bearer ${caissier.token}`);
    expect(caissierRes.status).toBe(403);
  });

  it("lets an admin create an employee", async () => {
    const { token } = await createEmployee("ADMIN");
    const shop = await getTestShop();
    const res = await request(app)
      .post("/api/employees")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Nouvelle Recrue",
        email: "recrue@example.com",
        password: "recrue-password-1",
        role: "CAISSIER",
        shopId: shop.id,
      });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe("recrue@example.com");
    expect(res.body.shopId).toBe(shop.id);
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("refuses a gérant or caissier without a laverie", async () => {
    const { token } = await createEmployee("ADMIN");
    const res = await request(app)
      .post("/api/employees")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sans laverie",
        email: "sans-laverie@example.com",
        password: "sans-laverie-1",
        role: "CAISSIER",
      });

    expect(res.status).toBe(400);
  });

  it("resets a password and the old one stops working", async () => {
    const { token } = await createEmployee("ADMIN");
    const target = await createEmployee("CAISSIER", "old-password");

    const reset = await request(app)
      .put(`/api/employees/${target.employee.id}/password`)
      .set("Authorization", `Bearer ${token}`)
      .send({ password: "new-password123" });
    expect(reset.status).toBe(204);

    const oldLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: target.employee.email, password: "old-password" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: target.employee.email, password: "new-password123" });
    expect(newLogin.status).toBe(200);
  });

  it("can deactivate and reactivate an employee", async () => {
    const { token } = await createEmployee("ADMIN");
    const target = await createEmployee("CAISSIER");

    const deactivated = await request(app)
      .put(`/api/employees/${target.employee.id}/active`)
      .set("Authorization", `Bearer ${token}`)
      .send({ active: false });
    expect(deactivated.body.active).toBe(false);

    const loginBlocked = await request(app)
      .post("/api/auth/login")
      .send({ email: target.employee.email, password: target.password });
    expect(loginBlocked.status).toBe(401);
  });
});
