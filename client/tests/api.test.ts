import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, ApiError, setToken } from "../src/api";

function mockFetchOnce(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      status,
      ok: status >= 200 && status < 300,
      json: async () => body,
    })
  );
}

describe("api()", () => {
  beforeEach(() => {
    setToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed JSON on success", async () => {
    mockFetchOnce(200, { hello: "world" });
    const result = await api<{ hello: string }>("/whatever");
    expect(result).toEqual({ hello: "world" });
  });

  it("returns undefined for 204 responses without parsing the body", async () => {
    mockFetchOnce(204, null);
    const result = await api("/whatever", { method: "DELETE" });
    expect(result).toBeUndefined();
  });

  it("throws the plain string error message as-is, without extra quoting", async () => {
    mockFetchOnce(409, { error: "Ce client a des commandes associées et ne peut pas être supprimé" });
    await expect(api("/clients/1", { method: "DELETE" })).rejects.toThrow(
      "Ce client a des commandes associées et ne peut pas être supprimé"
    );
  });

  it("stringifies structured (zod) errors", async () => {
    mockFetchOnce(400, { error: { fieldErrors: { name: ["Required"] } } });
    try {
      await api("/clients", { method: "POST" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).message).toContain("fieldErrors");
    }
  });

  it("falls back to a generic message when the response has no error field", async () => {
    mockFetchOnce(500, {});
    await expect(api("/whatever")).rejects.toThrow("Erreur 500");
  });

  it("attaches the stored bearer token to the request", async () => {
    setToken("my-token");
    mockFetchOnce(200, {});
    await api("/whatever");
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer my-token");
  });
});
