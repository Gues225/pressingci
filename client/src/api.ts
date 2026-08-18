export class ApiError extends Error {}

// Auth is a cookie set by the server (httpOnly — this file never sees the
// token itself); "same-origin" just makes explicit that the browser should
// attach it, which it already does by default for same-origin requests.
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent("auth:unauthorized"));
  }

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => undefined);
  if (!res.ok) {
    const message = !data?.error
      ? `Erreur ${res.status}`
      : typeof data.error === "string"
        ? data.error
        : JSON.stringify(data.error);
    throw new ApiError(message);
  }
  return data as T;
}

export async function downloadFile(path: string, filename: string) {
  const res = await fetch(`/api${path}`, { credentials: "same-origin" });
  if (res.status === 401) window.dispatchEvent(new CustomEvent("auth:unauthorized"));
  if (!res.ok) throw new ApiError(`Erreur ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
