export class ApiError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type ErrorBody = { error?: unknown; code?: unknown };

const ACTIVE_SHOP_KEY = "pressing.activeShopId";

// The owner (ADMIN) runs several laveries and picks one in the sidebar; the
// choice is sent with every request. Employees are pinned to their own shop
// server-side, so the header is harmless (and ignored) for them.
export function getStoredShopId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SHOP_KEY);
  } catch {
    return null;
  }
}

export function storeShopId(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_SHOP_KEY, id);
    else localStorage.removeItem(ACTIVE_SHOP_KEY);
  } catch {
    // Private-mode localStorage can throw; the in-memory selection still works.
  }
}

function shopHeaders(): Record<string, string> {
  const id = getStoredShopId();
  return id ? { "X-Shop-Id": id } : {};
}

// Auth is a cookie set by the server (httpOnly — this file never sees the
// token itself); "same-origin" just makes explicit that the browser should
// attach it, which it already does by default for same-origin requests.
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...shopHeaders(),
      ...options.headers,
    },
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => undefined);

  // Session gone (revoked, expired): the AuthContext listener drops the
  // current employee so the UI falls back to /login on the next render.
  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent("auth:unauthorized"));
  }

  // Server-side gate: the account still has a bootstrap/admin-set password.
  // Let the layout redirect to the change-password screen instead of showing
  // a generic 403 toast on every page.
  if (
    res.status === 403 &&
    typeof data === "object" &&
    data !== null &&
    (data as ErrorBody).code === "PASSWORD_CHANGE_REQUIRED"
  ) {
    window.dispatchEvent(new CustomEvent("auth:password-change-required"));
  }

  if (!res.ok) {
    const body = (data ?? {}) as ErrorBody;
    const message = !body.error
      ? `Erreur ${res.status}`
      : typeof body.error === "string"
        ? body.error
        : JSON.stringify(body.error);
    const code = typeof body.code === "string" ? body.code : undefined;
    throw new ApiError(message, res.status, code);
  }
  return data as T;
}

export async function downloadFile(path: string, filename: string) {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    headers: shopHeaders(),
  });
  if (res.status === 401) window.dispatchEvent(new CustomEvent("auth:unauthorized"));
  if (!res.ok) throw new ApiError(`Erreur ${res.status}`, res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
