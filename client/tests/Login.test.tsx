import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import Login from "../src/pages/Login";

function renderLogin() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <Login />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("Login page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("shows an error message when login fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 401,
        ok: false,
        json: async () => ({ error: "Identifiants incorrects" }),
      })
    );

    renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/mot de passe/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));

    expect(await screen.findByText(/email ou mot de passe incorrect/i)).toBeInTheDocument();
  });

  it("stores the token and employee on successful login", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({
          token: "abc123",
          employee: { id: "1", name: "Admin", email: "admin@pressing.local", role: "ADMIN" },
        }),
      })
    );

    renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/mot de passe/i), "admin123");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));

    await waitFor(() => expect(localStorage.getItem("pressing_token")).toBe("abc123"));
  });
});
