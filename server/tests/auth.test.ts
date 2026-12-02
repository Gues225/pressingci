import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee } from "./helpers";
import { prisma } from "../src/prisma";

describe("POST /api/auth/login", () => {
  it("sets an httpOnly session cookie for valid credentials and never returns a raw token", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeUndefined();
    expect(res.body.employee).toMatchObject({ email: employee.email, role: "ADMIN" });

    const cookie = res.headers["set-cookie"][0];
    expect(cookie).toContain("pressing_session=");
    expect(cookie.toLowerCase()).toContain("httponly");
  });

  it("the session cookie actually authenticates subsequent requests", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({ email: employee.email, password });
    const me = await agent.get("/api/auth/me");

    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: employee.id, email: employee.email, role: "ADMIN" });
  });

  it("rejects an incorrect password without setting a cookie", async () => {
    const { employee } = await createEmployee("ADMIN", "correct-horse");

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("rejects a deactivated employee even with the right password", async () => {
    const { employee, password } = await createEmployee("CAISSIER", "correct-horse");
    await prisma.employee.update({ where: { id: employee.id }, data: { active: false } });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password });

    expect(res.status).toBe(401);
  });

  it("rejects an unknown email", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "whatever" });

    expect(res.status).toBe(401);
  });

  it("locks the account after 5 failed attempts, even with the correct password on the 6th try", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: employee.email, password: "wrong" });
      expect(res.status).toBe(i < 4 ? 401 : 423);
    }

    const lockedButCorrect = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password });
    expect(lockedButCorrect.status).toBe(423);
  });

  it("resets the failed-attempt counter on a successful login", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");

    await request(app).post("/api/auth/login").send({ email: employee.email, password: "wrong" });
    await request(app).post("/api/auth/login").send({ email: employee.email, password: "wrong" });
    await request(app).post("/api/auth/login").send({ email: employee.email, password });

    const fresh = await prisma.employee.findUniqueOrThrow({ where: { id: employee.id } });
    expect(fresh.failedLoginAttempts).toBe(0);
    expect(fresh.lockedUntil).toBeNull();
  });
});

describe("POST /api/auth/logout", () => {
  it("revokes the session so the same cookie no longer authenticates", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");
    const agent = request.agent(app);

    await agent.post("/api/auth/login").send({ email: employee.email, password });
    expect((await agent.get("/api/auth/me")).status).toBe(200);

    const logoutRes = await agent.post("/api/auth/logout");
    expect(logoutRes.status).toBe(204);

    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("deletes the underlying Session row, not just the cookie", async () => {
    const { token, session } = await createEmployee();

    await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);

    const found = await prisma.session.findUnique({ where: { id: session.id } });
    expect(found).toBeNull();
  });
});

describe("GET /api/auth/me", () => {
  it("requires authentication", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("reflects the employee's current role, not a stale token claim", async () => {
    const { employee, token } = await createEmployee("CAISSIER");
    await prisma.employee.update({ where: { id: employee.id }, data: { role: "ADMIN" } });

    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.role).toBe("ADMIN");
  });
});

describe("session revocation via employee management", () => {
  it("deactivating an employee immediately invalidates their existing session", async () => {
    const admin = await createEmployee("ADMIN");
    const target = await createEmployee("CAISSIER");

    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${target.token}`)).status
    ).toBe(200);

    await request(app)
      .put(`/api/employees/${target.employee.id}/active`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ active: false });

    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${target.token}`)).status
    ).toBe(401);
  });

  it("resetting a password revokes that employee's existing sessions", async () => {
    const admin = await createEmployee("ADMIN");
    const target = await createEmployee("CAISSIER");

    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${target.token}`)).status
    ).toBe(200);

    await request(app)
      .put(`/api/employees/${target.employee.id}/password`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ password: "brand-new-password123" });

    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${target.token}`)).status
    ).toBe(401);
  });
});

describe("mandatory password change", () => {
  it("blocks every business route until the provisional password is replaced", async () => {
    const { employee, token } = await createEmployee("ADMIN", "provisional-password");
    await prisma.employee.update({
      where: { id: employee.id },
      data: { mustChangePassword: true },
    });

    // /auth/me stays reachable so the SPA can find out why it's blocked.
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.mustChangePassword).toBe(true);

    const blocked = await request(app).get("/api/clients").set("Authorization", `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("PASSWORD_CHANGE_REQUIRED");

    const changed = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "provisional-password", newPassword: "a-real-personal-password" });
    expect(changed.status).toBe(204);

    const nowAllowed = await request(app).get("/api/clients").set("Authorization", `Bearer ${token}`);
    expect(nowAllowed.status).toBe(200);
  });

  it("rejects a change with the wrong current password", async () => {
    const { token } = await createEmployee("ADMIN", "provisional-password");

    const res = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "not-the-right-one", newPassword: "a-real-personal-password" });

    expect(res.status).toBe(400);
  });
});
