import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { api, setToken, getToken } from "../api";
import type { Employee } from "../types";

interface AuthContextValue {
  employee: Employee | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const EMPLOYEE_KEY = "pressing_employee";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [employee, setEmployee] = useState<Employee | null>(() => {
    const raw = localStorage.getItem(EMPLOYEE_KEY);
    return raw ? (JSON.parse(raw) as Employee) : null;
  });
  const [loading, setLoading] = useState(false);

  async function login(email: string, password: string) {
    setLoading(true);
    try {
      const data = await api<{ token: string; employee: Employee }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      localStorage.setItem(EMPLOYEE_KEY, JSON.stringify(data.employee));
      setEmployee(data.employee);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setToken(null);
    localStorage.removeItem(EMPLOYEE_KEY);
    setEmployee(null);
  }

  return (
    <AuthContext.Provider value={{ employee, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return ctx;
}

export function isAuthenticated() {
  return Boolean(getToken());
}
