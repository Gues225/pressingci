import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";

const FIVE_MIN = 5 * 60 * 1000;
const EMPLOYEE = { id: "1", name: "Admin", email: "admin@pressing.local", role: "ADMIN", active: true };

function Probe() {
  const { employee } = useAuth();
  return <div data-testid="status">{employee ? "in" : "out"}</div>;
}

// AuthProvider hydrates itself via GET /auth/me on mount, and logout() (both
// manual and idle-triggered) fires a best-effort POST /auth/logout — every
// test needs both endpoints mocked, not just the one it's directly probing.
function mockSession() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/auth/me")) return { status: 200, ok: true, json: async () => EMPLOYEE };
      if (url.includes("/auth/logout")) return { status: 204, ok: true, json: async () => undefined };
      throw new Error(`Unexpected fetch in test: ${url}`);
    })
  );
}

// Fake timers must be installed *before* rendering, otherwise the idle
// countdown's setTimeout (scheduled the moment `employee` becomes truthy)
// registers as a real timer that vi.advanceTimersByTime can't see or
// control. advanceTimersByTimeAsync is used everywhere instead of the sync
// variant because it also lets the mocked fetch's promise chain (real
// microtasks, unaffected by fake timers) actually resolve in between ticks.
async function renderAndWaitForHydration() {
  vi.useFakeTimers();
  mockSession();
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByTestId("status")).toHaveTextContent("in");
}

describe("idle auto-logout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("logs the user out after 5 minutes without any activity", async () => {
    await renderAndWaitForHydration();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(FIVE_MIN);
    });

    expect(screen.getByTestId("status")).toHaveTextContent("out");
  });

  it("stays logged in if activity resets the timer before it fires", async () => {
    await renderAndWaitForHydration();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("in");

    await act(async () => {
      window.dispatchEvent(new Event("keydown"));
      await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("in");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("out");
  });
});
