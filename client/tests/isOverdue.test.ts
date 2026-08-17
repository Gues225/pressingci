import { describe, it, expect } from "vitest";
import { isOverdue } from "../src/pages/Orders";
import type { Order } from "../src/types";

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: "1",
    reference: "CMD-2026-0001",
    status: "RECU",
    client: { id: "c1", name: "Test", phone: "000", createdAt: "" },
    employee: { id: "e1", name: "Test", email: "t@test.com", role: "ADMIN", active: true },
    items: [],
    payments: [],
    dueDate: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("isOverdue", () => {
  it("is false when there is no due date", () => {
    expect(isOverdue(makeOrder({ dueDate: null }))).toBe(false);
  });

  it("is true when the due date is in the past and the order is still open", () => {
    expect(isOverdue(makeOrder({ dueDate: "2020-01-01T00:00:00.000Z", status: "RECU" }))).toBe(true);
  });

  it("is false when the due date is in the future", () => {
    expect(isOverdue(makeOrder({ dueDate: "2999-01-01T00:00:00.000Z", status: "RECU" }))).toBe(false);
  });

  it("is false once the order is delivered, even past its due date", () => {
    expect(isOverdue(makeOrder({ dueDate: "2020-01-01T00:00:00.000Z", status: "LIVRE" }))).toBe(false);
  });

  it("is false once the order is cancelled, even past its due date", () => {
    expect(isOverdue(makeOrder({ dueDate: "2020-01-01T00:00:00.000Z", status: "ANNULE" }))).toBe(false);
  });
});
