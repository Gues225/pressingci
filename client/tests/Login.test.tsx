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

// AuthProvider always calls GET /auth/me on mount to find out whether a
// session cookie is already valid; every test needs to account for that
// call in addition to whatever /auth/login response it cares about.
function mockAuthFetch(loginResponse: { status: number; body: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/auth/me")) {
        return { status: 401, ok: false, json: async () => ({ error: "Authentification requise" }) };
      }
      // A successful ADMIN login makes AuthContext load the laverie list. It
      // must be an array — the login body would otherwise be stored as `shops`
      // and `shops.find(...)` would throw during render.
      if (url.includes("/shops")) {
        return { status: 200, ok: true, json: async () => [] };
      }
      return {
        status: loginResponse.status,
        ok: loginResponse.status >= 200 && loginResponse.status < 300,
        json: async () => loginResponse.body,
      };
    })
  );
}

describe("Login page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows an error message when login fails", async () => {
    mockAuthFetch({ status: 401, body: { error: "Identifiants incorrects" } });

    renderLogin();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/email/i), "admin@example.com");
    await user.type(await screen.findByLabelText(/mot de passe/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));

    expect(await screen.findByText(/identifiants incorrects/i)).toBeInTheDocument();
  });

  it("shows the account-lockout message from the server, not a generic one", async () => {
    mockAuthFetch({
      status: 423,
      body: { error: "Compte bloqué après 5 échecs. Réessayez dans 15 min." },
    });

    renderLogin();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/email/i), "admin@example.com");
    await user.type(await screen.findByLabelText(/mot de passe/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));

    expect(await screen.findByText(/compte bloqué après 5 échecs/i)).toBeInTheDocument();
  });

  it("navigates away and exposes the employee once login succeeds", async () => {
    mockAuthFetch({
      status: 200,
      body: { employee: { id: "1", name: "Admin", email: "admin@pressing.local", role: "ADMIN" } },
    });

    renderLogin();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/email/i), "admin@example.com");
    await user.type(await screen.findByLabelText(/mot de passe/i), "admin123");
    await user.click(screen.getByRole("button", { name: /se connecter/i }));

    // On success Login renders <Navigate to="/"> and unmounts itself — the
    // login form disappearing is the observable proof the employee state
    // updated (there is no client-side token to inspect anymore).
    await waitFor(() => expect(screen.queryByRole("button", { name: /se connecter/i })).toBeNull());
  });
});
