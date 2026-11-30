/**
 * API client for Velora backend. Attaches Bearer token, refreshes on 401, handles auth cleanup.
 */

import {
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredUser,
  setStoredAuth,
  clearStoredAuth,
} from "./auth-storage";
import type { AuthUser } from "./auth-types";

const getBaseUrl = (): string => {
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) {
    return (import.meta.env.VITE_API_BASE_URL as string).replace(/\/$/, "");
  }
  return "http://localhost:8000/api";
};

export const API_BASE = getBaseUrl();

function getAcceptLanguage(): string {
  if (typeof window === "undefined") return "fa";
  const stored =
    window.localStorage.getItem("app-language") ??
    window.localStorage.getItem("i18nextLng") ??
    "fa";
  return stored.startsWith("en") ? "en" : "fa";
}

function withAcceptLanguage(headers: Record<string, string>): Record<string, string> {
  return { ...headers, "Accept-Language": getAcceptLanguage() };
}

export interface ApiError {
  error?: string;
  [key: string]: unknown;
}

/** Preserve structured API errors so forms can offer actionable guidance. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refresh = getStoredRefreshToken();
  if (!refresh) return null;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/token/refresh/`, {
          method: "POST",
          headers: withAcceptLanguage({
            "Content-Type": "application/json",
            Accept: "application/json",
          }),
          body: JSON.stringify({ refresh }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { access: string; refresh?: string };
        const user = getStoredUser();
        if (user) {
          setStoredAuth(
            { access: data.access, refresh: data.refresh ?? refresh },
            user,
          );
        }
        return data.access;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const token = getStoredAccessToken();
  const headers = withAcceptLanguage({
    "Content-Type": "application/json",
    Accept: "application/json",
  });
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function getAuthHeadersNoContentType(): Promise<HeadersInit> {
  const token = getStoredAccessToken();
  const headers = withAcceptLanguage({ Accept: "application/json" });
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function clearAuth(): void {
  clearStoredAuth();
}

const PUBLIC_AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password"];

/** Wipe session and send the user to login when refresh can no longer recover. */
function handleUnauthorizedSession(): void {
  clearAuth();
  if (typeof window === "undefined") return;
  const { pathname, search } = window.location;
  if (PUBLIC_AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return;
  }
  const redirectTo = encodeURIComponent(`${pathname}${search}`);
  window.location.replace(`/login?redirectTo=${redirectTo}`);
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
  retried = false,
): Promise<Response> {
  const url = path.startsWith("http") ? path : `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  // FormData must not carry Content-Type: application/json — the browser sets multipart boundary.
  const baseHeaders = isFormData
    ? await getAuthHeadersNoContentType()
    : await getAuthHeaders();
  const res = await fetch(url, {
    ...options,
    headers: {
      ...baseHeaders,
      ...(options.headers as Record<string, string>),
    },
  });
  if (res.status === 401 && !path.includes("/auth/login")) {
    if (!retried) {
      const newAccess = await refreshAccessToken();
      if (newAccess) {
        return apiFetch(path, options, true);
      }
    }
    // Refresh failed, or a fresh access token still got 401 — session is unusable.
    handleUnauthorizedSession();
  }
  return res;
}

export async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, options);
  const raw = await res.text();
  let data: (T & ApiError) | (ApiError & { detail?: unknown }) = {};
  if (raw) {
    try {
      data = JSON.parse(raw) as T & ApiError;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const apiError = data as ApiError & { detail?: unknown; error?: unknown };
    const nested =
      typeof apiError.error === "object" &&
      apiError.error !== null &&
      "message" in (apiError.error as object)
        ? String((apiError.error as { message: string }).message)
        : null;
    const detail =
      typeof apiError.detail === "string"
        ? apiError.detail
        : apiError.detail
          ? JSON.stringify(apiError.detail)
          : null;
    const flatError = typeof apiError.error === "string" ? apiError.error : null;
    const message =
      nested ??
      flatError ??
      detail ??
      (raw && raw.trim() ? raw.trim() : null) ??
      (res.statusText || "Request failed");
    const payload =
      typeof apiError.error === "object" && apiError.error !== null
        ? apiError.error as Record<string, unknown>
        : undefined;
    throw new ApiRequestError(
      message,
      res.status,
      typeof payload?.code === "string" ? payload.code : undefined,
      payload?.details,
    );
  }
  if (!raw) return {} as T;
  return data as T;
}

async function fetchBinary(path: string): Promise<Response> {
  const res = await apiFetch(path, { method: "GET", headers: await getAuthHeadersNoContentType() });
  if (!res.ok) {
    const text = await res.text();
    let msg = res.statusText;
    try {
      const payload = JSON.parse(text) as {error?: string | {message?: string}};
      msg = typeof payload.error === "string" ? payload.error : payload.error?.message ?? msg;
    } catch {
      if (text) msg = text;
    }
    throw new Error(msg);
  }
  return res;
}

export async function apiBlob(path: string): Promise<Blob> {
  return (await fetchBinary(path)).blob();
}

export async function downloadApiAttachment(path: string, fallbackFilename: string): Promise<void> {
  const response = await fetchBinary(path);
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="([^"]+)"/i)?.[1] ?? fallbackFilename;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function apiFormData<T>(
  path: string,
  formData: FormData,
  options: { method?: string } = {},
): Promise<T> {
  const res = await apiFetch(path, {
    method: options.method ?? "POST",
    headers: await getAuthHeadersNoContentType(),
    body: formData,
  });
  const raw = await res.text();
  let data: (T & ApiError) | (ApiError & { detail?: unknown }) = {};
  if (raw) {
    try {
      data = JSON.parse(raw) as T & ApiError;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const apiError = data as ApiError & { detail?: unknown; error?: unknown };
    const nested =
      typeof apiError.error === "object" &&
      apiError.error !== null &&
      "message" in (apiError.error as object)
        ? String((apiError.error as { message: string }).message)
        : null;
    const detail =
      typeof apiError.detail === "string"
        ? apiError.detail
        : apiError.detail
          ? JSON.stringify(apiError.detail)
          : null;
    const flatError = typeof apiError.error === "string" ? apiError.error : null;
    const message =
      nested ??
      flatError ??
      detail ??
      (raw && raw.trim() ? raw.trim() : null) ??
      (res.statusText || "Request failed");
    const payload =
      typeof apiError.error === "object" && apiError.error !== null
        ? (apiError.error as Record<string, unknown>)
        : undefined;
    throw new ApiRequestError(
      message,
      res.status,
      typeof payload?.code === "string" ? payload.code : undefined,
      payload?.details,
    );
  }
  if (!raw) return {} as T;
  return data as T;
}

export async function apiUploadFile<T = { created: number; errors: unknown[] }>(
  path: string,
  file: File,
): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch(path, {
    method: "POST",
    headers: await getAuthHeadersNoContentType(),
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as T & ApiError;
  if (!res.ok) {
    throw new Error((data as ApiError).error ?? (res.statusText || "Request failed"));
  }
  return data as T;
}

export async function restoreSessionFromServer(allowOfflineProfile = false): Promise<AuthUser | null> {
  const token = getStoredAccessToken();
  if (!token) return null;
  try {
    return await apiJson<AuthUser>("/auth/profile/");
  } catch (error) {
    // A failed connection gives no authentication decision. Unit reports can
    // still recover the signed-in actor's local drafts from this browser.
    if (allowOfflineProfile && error instanceof TypeError) return getStoredUser();
    const refreshed = await refreshAccessToken();
    if (!refreshed) {
      clearAuth();
      return null;
    }
    try {
      return await apiJson<AuthUser>("/auth/profile/");
    } catch {
      clearAuth();
      return null;
    }
  }
}
