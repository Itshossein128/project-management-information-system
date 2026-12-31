/**
 * API client for Velora backend. Attaches Bearer token, refreshes on 401, handles auth cleanup.
 */

import {
  getStoredAccessToken,
  getStoredActorId,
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

// Concurrent requests share a refresh only within the session that sent them.
const refreshing = new Map<string, Promise<string | null>>();

async function refreshAccessToken(refresh: string, access: string | null): Promise<string | null> {
  const existing = refreshing.get(refresh);
  if (existing) return existing;
  const request = (async () => {
    const res = await fetch(`${API_BASE}/auth/token/refresh/`, {
      method: "POST",
      headers: withAcceptLanguage({ "Content-Type": "application/json", Accept: "application/json" }),
      body: JSON.stringify({ refresh }),
    });
    if ([400, 401, 403].includes(res.status)) return null;
    // A temporary outage or rate limit is not a decision to revoke the session.
    if (!res.ok) throw new ApiRequestError(res.statusText, res.status);
    const data = await res.json();
    if (typeof data?.access !== "string" || !data.access.trim()) {
      throw new Error("Invalid token refresh response");
    }
    const user = getStoredUser();
    if (!user || refresh !== getStoredRefreshToken() || access !== getStoredAccessToken()) return null;
    setStoredAuth({ access: data.access, refresh: data.refresh ?? refresh }, user);
    return data.access as string;
  })();
  refreshing.set(refresh, request);
  try {
    return await request;
  } finally {
    refreshing.delete(refresh);
  }
}

export function clearAuth(): void {
  clearStoredAuth();
}

const PUBLIC_AUTH_PATHS = ["/login", "/register", "/setup", "/forgot-password", "/reset-password"];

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
  const access = getStoredAccessToken();
  const refresh = getStoredRefreshToken();
  const actor = getStoredActorId();
  const headers = new Headers(withAcceptLanguage({ Accept: "application/json" }));
  if (!isFormData && options.body != null) headers.set("Content-Type", "application/json");
  if (access) headers.set("Authorization", `Bearer ${access}`);
  new Headers(options.headers).forEach((value, key) => headers.set(key, value));
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && !path.includes("/auth/login")) {
    const unchanged = () => access === getStoredAccessToken() && refresh === getStoredRefreshToken()
      && actor === getStoredActorId();
    if (!unchanged()) {
      // A concurrent request may already have renewed this actor's token.
      if (!retried && actor && actor === getStoredActorId() && getStoredAccessToken() !== access
          && getStoredAccessToken()) return apiFetch(path, options, true);
      return res;
    }
    if (!retried && refresh) {
      const newAccess = await refreshAccessToken(refresh, access);
      if (newAccess && newAccess === getStoredAccessToken() && actor === getStoredActorId()) {
        return apiFetch(path, options, true);
      }
    }
    if (unchanged()) handleUnauthorizedSession();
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

async function fetchBinary(path: string, signal?: AbortSignal): Promise<Response> {
  const res = await apiFetch(path, { method: "GET", signal });
  if (!res.ok) {
    const text = await res.text();
    let msg = res.statusText;
    let code: string | undefined;
    let details: unknown;
    try {
      const payload = JSON.parse(text) as {
        error?: string | { message?: string; code?: string; details?: unknown };
      };
      if (typeof payload.error === "string") {
        msg = payload.error;
      } else if (payload.error) {
        msg = payload.error.message ?? msg;
        code = payload.error.code;
        details = payload.error.details;
      }
    } catch {
      if (text) msg = text;
    }
    throw new ApiRequestError(msg, res.status, code, details);
  }
  return res;
}

export async function apiBlob(path: string): Promise<Blob> {
  return (await fetchBinary(path)).blob();
}

export interface DownloadAttachmentResult {
  filename: string;
  headers: Headers;
}

export async function downloadApiAttachmentWithMeta(
  path: string,
  fallbackFilename: string,
  signal?: AbortSignal,
): Promise<DownloadAttachmentResult> {
  const response = await fetchBinary(path, signal);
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
  return { filename, headers: response.headers };
}

export async function downloadApiAttachment(path: string, fallbackFilename: string): Promise<void> {
  await downloadApiAttachmentWithMeta(path, fallbackFilename);
}

export async function apiFormData<T>(
  path: string,
  formData: FormData,
  options: { method?: string } = {},
): Promise<T> {
  return apiJson<T>(path, { method: options.method ?? "POST", body: formData });
}

export async function apiUploadFile<T = { created: number; errors: unknown[] }>(
  path: string,
  file: File,
): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  return apiFormData<T>(path, form);
}

export async function restoreSessionFromServer(allowOfflineProfile = false): Promise<AuthUser | null> {
  const actor = getStoredActorId();
  if (!getStoredAccessToken()) return null;
  try {
    // apiFetch already handles a 401 and performs at most one retry.
    const profile = await apiJson<AuthUser>("/auth/profile/");
    return actor === getStoredActorId() && getStoredAccessToken() ? profile : null;
  } catch (error) {
    if (allowOfflineProfile && error instanceof TypeError && actor === getStoredActorId()) {
      return getStoredUser();
    }
    return null;
  }
}
