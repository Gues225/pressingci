import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api";
import type { Employee } from "../types";

interface AuthContextValue {
  employee: Employee | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  loading: boolean;
  initializing: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "wheel", "touchstart", "scroll"] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);

  // The session lives in an httpOnly cookie this code can't read directly,
  // so on mount we ask the server who (if anyone) it belongs to, rather than
  // trusting any client-side cache of "am I logged in".
  useEffect(() => {
    api<Employee>("/auth/me")
      .then(setEmployee)
      .catch(() => setEmployee(null))
      .finally(() => setInitializing(false));
  }, []);

  async function login(email: string, password: string) {
    setLoading(true);
    try {
      const data = await api<{ employee: Employee }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setEmployee(data.employee);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setEmployee(null);
    api("/auth/logout", { method: "POST" }).catch(() => undefined);
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    await api("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    setEmployee((current) =>
      current ? { ...current, mustChangePassword: false } : current
    );
  }

  useEffect(() => {
    function handleUnauthorized() {
      setEmployee(null);
    }
    // The server refuses every route but the recovery ones while the flag is
    // set; mirror that state locally so the router can redirect instead of
    // leaving the user on a page that can't load.
    function handlePasswordChangeRequired() {
      setEmployee((current) =>
        current ? { ...current, mustChangePassword: true } : current
      );
    }
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    window.addEventListener("auth:password-change-required", handlePasswordChangeRequired);
    return () => {
      window.removeEventListener("auth:unauthorized", handleUnauthorized);
      window.removeEventListener("auth:password-change-required", handlePasswordChangeRequired);
    };
  }, []);

  useEffect(() => {
    if (!employee) return;

    let timer: ReturnType<typeof setTimeout>;

    function resetTimer() {
      clearTimeout(timer);
      timer = setTimeout(logout, IDLE_TIMEOUT_MS);
    }

    resetTimer();
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, resetTimer));

    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, resetTimer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employee]);

  return (
    <AuthContext.Provider value={{ employee, login, logout, changePassword, loading, initializing }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return ctx;
}

