import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app";

describe("app-level behavior", () => {
  it("GET /api/health responds ok without auth", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("responds with JSON, not an HTML error page, for an unknown /api route", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/json/);
    expect(res.body).toEqual({ error: "Route introuvable" });
  });
});
