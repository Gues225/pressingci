import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import ChangePassword from "../src/pages/ChangePassword";

const EMPLOYEE = {
  id: "1",
  name: "Admin",
  email: "admin@example.com",
  role: "ADMIN",
  active: true,
  mustChangePassword: true,
};

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/auth/me")) {
        return { status: 200, ok: true, json: async () => EMPLOYEE };
      }
      if (url.includes("/auth/change-password")) {
        expect(init?.method).toBe("POST");
        return { status: 204, ok: true, json: async () => undefined };
      }
      return { status: 404, ok: false, json: async () => ({ error: "introuvable" }) };
    })
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/change-password"]}>
      <AuthProvider>
        <Routes>
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/" element={<div>Accueil</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("ChangePassword page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("warns that the current password is provisional", async () => {
    mockFetch();
    renderPage();
    expect(await screen.findByText(/mot de passe provisoire/i)).toBeInTheDocument();
  });

  it("refuses mismatched confirmation without calling the API", async () => {
    mockFetch();
    renderPage();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/mot de passe actuel/i), "provisional-password");
    await user.type(screen.getByLabelText(/^nouveau mot de passe$/i), "a-real-personal-password");
    await user.type(
      screen.getByLabelText(/confirmer le nouveau mot de passe/i),
      "a-different-password"
    );
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));

    expect(await screen.findByText(/ne correspondent pas/i)).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("change-password"))).toBe(
      false
    );
  });

  it("saves the new password and leaves the gate", async () => {
    mockFetch();
    renderPage();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/mot de passe actuel/i), "provisional-password");
    await user.type(screen.getByLabelText(/^nouveau mot de passe$/i), "a-real-personal-password");
    await user.type(
      screen.getByLabelText(/confirmer le nouveau mot de passe/i),
      "a-real-personal-password"
    );
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));

    expect(await screen.findByText("Accueil")).toBeInTheDocument();
  });
});
