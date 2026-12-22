export type ApiIdentity = {
  id: string;
  schoolId: string;
  authUserId: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  roles: string[];
  permissions: string[];
};

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api/v1";

export async function getCurrentIdentity(accessToken: string): Promise<ApiIdentity> {
  const response = await fetch(`${apiBaseUrl}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await response.json() as { success: boolean; data?: ApiIdentity; error?: { message?: string } };
  if (!response.ok || !body.success || !body.data) {
    throw new Error(body.error?.message ?? "Unable to load your ERP account.");
  }
  return body.data;
}

/**
 * Local development sign-in against `POST /auth/dev-login`. Used whenever the
 * Supabase keys are absent: the backend issues the token, and everything
 * after it (`/auth/me`, role routing, scope checks) is identical to the
 * real sign-in flow.
 */
export async function devSignIn(email: string, password: string): Promise<string> {
  const response = await fetch(`${apiBaseUrl}/auth/dev-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json() as { success: boolean; data?: { accessToken?: string }; error?: { message?: string } };
  if (!response.ok || !body.success || !body.data?.accessToken) {
    throw new Error(body.error?.message ?? "Unable to sign in.");
  }
  return body.data.accessToken;
}
