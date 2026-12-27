/**
 * One authenticated fetch helper for every backend call.
 *
 * The backend answers `{ success, data }` envelopes; this unwraps them and
 * throws `Error(message)` on failure so callers deal in plain values.
 * The token comes from the dev sign-in (localStorage) or the Supabase
 * session — whichever mode is active — and is kept in sync by AppContext.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api/v1";
const DEV_TOKEN_KEY = "school-erp-dev-token";

let accessToken: string | null = null;
/** finance-vault session — memory only, cleared with the access token */
let vaultToken: string | null = null;

/** AppContext calls this after every sign-in / session restore. */
export function setAccessToken(token: string | null) {
  accessToken = token;
  // A dead session can't hold a vault open.
  if (!token) vaultToken = null;
}

/** AppContext calls this after POST /auth/vault succeeds (or on lock). */
export function setVaultToken(token: string | null) {
  vaultToken = token;
}

async function resolveToken(): Promise<string | null> {
  if (accessToken) return accessToken;
  const dev = localStorage.getItem(DEV_TOKEN_KEY);
  if (dev) {
    accessToken = dev;
    return dev;
  }
  // Supabase mode: the session lives in supabase-js, resolve it on demand.
  try {
    const { getSupabaseClient, isAuthConfigured } = await import("../lib/supabase");
    if (isAuthConfigured) {
      const { data } = await getSupabaseClient().auth.getSession();
      const token = data.session?.access_token ?? null;
      accessToken = token;
      return token;
    }
  } catch {
    /* not configured — fall through to unauthenticated */
  }
  return null;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type Envelope<T> = { success: true; data: T } | { success: false; error: { code: string; message: string } };

export async function apiRequest<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  const token = await resolveToken();
  const response = await fetch(`${API_BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(vaultToken ? { "x-vault-token": vaultToken } : {}),
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  let body: Envelope<T>;
  try {
    body = (await response.json()) as Envelope<T>;
  } catch {
    throw new ApiError(`Request failed (${response.status})`, "BAD_RESPONSE", response.status);
  }
  if (!response.ok || !body.success) {
    const error = !body.success ? body.error : { code: "REQUEST_FAILED", message: "Request failed." };
    throw new ApiError(error.message, error.code, response.status);
  }
  return body.data;
}

export const apiGet = <T>(path: string) => apiRequest<T>(path);
export const apiPost = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "POST", body });
export const apiPatch = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PATCH", body });
export const apiPut = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PUT", body });
export const apiDelete = <T>(path: string) => apiRequest<T>(path, { method: "DELETE" });
