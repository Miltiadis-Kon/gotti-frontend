/**
 * Client-side auth session + authenticated fetch.
 *
 * Contract with gotti-backend:
 *   POST /api/auth/register {email, password, name?, riskLevel?, riskScore?, answers?}
 *   POST /api/auth/login    {email, password}
 *     -> {access_token, token_type: "bearer", user: UserProfile}
 * Every other backend call carries `Authorization: Bearer <access_token>`; the backend derives
 * the user from the token, so the UI never sends a user_id.
 */

import { getBackendApiUrl } from "@/lib/api-config";
import type { UserProfile } from "@/types/user-data";

const SESSION_KEY = "gotti_session";
export const AUTH_CHANGED_EVENT = "gotti_auth_changed";

// Keys written by the old localStorage-only store; wiped on login/logout so no stale demo money survives.
const LEGACY_KEYS = [
  "gotti_user_profile",
  "gotti_sub_accounts",
  "gotti_fund_transactions",
  "gotti_store_initialized",
  "gotti_active_sub_account_id",
  "gotti_active_sub_account",
];

export interface AuthSession {
  accessToken: string;
  user: UserProfile;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    return parsed && typeof parsed.accessToken === "string" && parsed.accessToken ? parsed : null;
  } catch {
    return null;
  }
}

function emitAuthChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

function clearLegacyKeys() {
  for (const key of LEGACY_KEYS) window.localStorage.removeItem(key);
}

export function saveSession(session: AuthSession): void {
  if (typeof window === "undefined") return;
  clearLegacyKeys();
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  emitAuthChanged();
}

/** Update the cached user profile without touching the token. */
export function updateSessionUser(user: UserProfile): void {
  const current = getSession();
  if (!current) return;
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...current, user }));
  emitAuthChanged();
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  clearLegacyKeys();
  emitAuthChanged();
}

const PUBLIC_PATHS = ["/login", "/signup"];

function handleUnauthorized() {
  clearSession();
  if (typeof window !== "undefined" && !PUBLIC_PATHS.includes(window.location.pathname)) {
    window.location.assign("/login");
  }
}

/** Extract a readable message from a FastAPI error body ({detail: str | [{msg}]}). */
async function readErrorDetail(res: Response): Promise<string> {
  const fallback = `Request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ""})`;
  try {
    const text = await res.text();
    if (!text) return fallback;
    try {
      const body = JSON.parse(text);
      const detail = body?.detail ?? body?.message ?? body?.error;
      if (typeof detail === "string" && detail) return detail;
      if (Array.isArray(detail)) {
        const msgs = detail.map((d: any) => (typeof d === "string" ? d : d?.msg)).filter(Boolean);
        if (msgs.length) return msgs.join("; ");
      }
      return fallback;
    } catch {
      return text.length < 300 ? text : fallback;
    }
  } catch {
    return fallback;
  }
}

export interface ApiFetchOptions extends RequestInit {
  /** Don't clear the session / redirect on 401 (used by the login form itself). */
  skipAuthRedirect?: boolean;
}

/**
 * fetch() wrapper: adds the bearer token, JSON content type, no-store caching; throws ApiError
 * (with the backend's `detail`) on any non-2xx response; on 401 logs out and redirects to /login.
 */
export async function apiFetch<T = unknown>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipAuthRedirect, ...init } = options;
  const headers = new Headers(init.headers);
  const session = getSession();
  if (session) headers.set("Authorization", `Bearer ${session.accessToken}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!headers.has("Accept")) headers.set("Accept", "application/json");

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, cache: "no-store" });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError(0, "Service unreachable. Check your connection and try again.");
  }

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    if (res.status === 401 && !skipAuthRedirect) handleUnauthorized();
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

function toSession(body: AuthResponse): AuthSession {
  if (!body || typeof body.access_token !== "string" || !body.access_token || !body.user) {
    throw new ApiError(500, "The server did not return an access token.");
  }
  return { accessToken: body.access_token, user: body.user };
}

export async function loginRequest(email: string, password: string): Promise<AuthSession> {
  const body = await apiFetch<AuthResponse>(`${getBackendApiUrl()}/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    skipAuthRedirect: true,
  });
  const session = toSession(body);
  saveSession(session);
  return session;
}

export async function registerRequest(params: {
  email: string;
  password: string;
  name?: string;
  riskLevel?: number;
  riskScore?: number;
  answers?: Record<number, string>;
}): Promise<AuthSession> {
  const body = await apiFetch<AuthResponse>(`${getBackendApiUrl()}/auth/register`, {
    method: "POST",
    body: JSON.stringify({ ...params, email: params.email.trim().toLowerCase() }),
    skipAuthRedirect: true,
  });
  const session = toSession(body);
  saveSession(session);
  return session;
}

export function errorMessage(err: unknown, fallback = "Something went wrong."): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
