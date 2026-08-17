import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";

const FIVE_MIN = 5 * 60 * 1000;

function Probe() {
  const { employee } = useAuth();
  return <div data-testid="status">{employee ? "in" : "out"}</div>;
}

function seedLoggedInState() {
  localStorage.setItem("pressing_token", "abc123");
  localStorage.setItem(
    "pressing_employee",
    JSON.stringify({ id: "1", name: "Admin", email: "admin@pressing.local", role: "ADMIN" })
  );
}

describe("idle auto-logout", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("logs the user out after 5 minutes without any activity", () => {
    seedLoggedInState();
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    expect(screen.getByTestId("status")).toHaveTextContent("in");

    act(() => {
      vi.advanceTimersByTime(FIVE_MIN);
    });

    expect(screen.getByTestId("status")).toHaveTextContent("out");
  });

  it("stays logged in if activity resets the timer before it fires", () => {
    seedLoggedInState();
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    act(() => {
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("in");

    act(() => {
      window.dispatchEvent(new Event("keydown"));
      vi.advanceTimersByTime(4 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("in");

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(screen.getByTestId("status")).toHaveTextContent("out");
  });
});
