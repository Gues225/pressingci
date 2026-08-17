import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { createEmployee } from "./helpers";
import { prisma } from "../src/prisma";

describe("POST /api/auth/login", () => {
  it("returns a token for valid credentials", async () => {
    const { employee, password } = await createEmployee("ADMIN", "correct-horse");

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.employee).toMatchObject({ email: employee.email, role: "ADMIN" });
  });

  it("rejects an incorrect password", async () => {
    const { employee } = await createEmployee("ADMIN", "correct-horse");

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: employee.email, password: "wrong-password" });

    expect(res.status).toBe(401);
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
});
