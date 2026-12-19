import { randomBytes } from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import type { Role } from "../../common/constants/roles.js";
import { getPrisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { recordAuditEvent } from "../audit/audit.service.js";

type SupabaseAuthUser = { id: string; email?: string };

function serviceAccess() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(
      "AUTH_NOT_CONFIGURED",
      "Account creation is not configured. Add SUPABASE_SERVICE_ROLE_KEY to backend/.env.",
      503,
    );
  }
  return { url: env.SUPABASE_URL.replace(/\/$/, ""), serviceKey: env.SUPABASE_SERVICE_ROLE_KEY };
}

async function authAdmin(path: string, init: RequestInit = {}) {
  const { url, serviceKey } = serviceAccess();
  const response = await fetch(`${url}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  return { status: response.status, body };
}

async function findAuthUserByEmail(email: string): Promise<SupabaseAuthUser | undefined> {
  for (let page = 1; page <= 10; page += 1) {
    const { status, body } = await authAdmin(`/admin/users?page=${page}&perPage=200`);
    if (status !== 200 || !body) return undefined;
    const users = (body.users ?? []) as SupabaseAuthUser[];
    const match = users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (users.length < 200) return undefined;
  }
  return undefined;
}

export function generatePassword() {
  return randomBytes(9).toString("base64url");
}

/** Creates the Supabase Auth account, or reuses it when the address is already registered. */
export async function ensureAuthUser(email: string, password: string, displayName?: string): Promise<string> {
  const { status, body } = await authAdmin("/admin/users", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      ...(displayName ? { display_name: displayName } : {}),
    }),
  });

  if (status === 200 || status === 201) return (body as SupabaseAuthUser).id;

  if (status === 422 || status === 409) {
    const existing = await findAuthUserByEmail(email);
    if (existing) return existing.id;
  }

  throw new AppError("AUTH_ACCOUNT_CREATE_FAILED", `Supabase rejected the account request (${status}).`, 502);
}

export type ProvisionInput = {
  schoolId: string;
  email: string;
  role: Role;
  displayName?: string;
  /** When omitted a password is generated and returned so it can be shown once. */
  password?: string;
  authUserId?: string;
};

/**
 * Ensures the Supabase Auth account exists, then upserts the ERP user and role
 * assignment. Safe to repeat: an existing account and role link are reused.
 */
export async function provisionErpUser(input: ProvisionInput) {
  const prisma = getPrisma();
  const password = input.password ?? generatePassword();
  const authUserId = input.authUserId ?? (await ensureAuthUser(input.email, password, input.displayName));

  const user = await prisma.user.upsert({
    where: { schoolId_email: { schoolId: input.schoolId, email: input.email } },
    update: { authUserId, status: "ACTIVE", displayName: input.displayName ?? undefined },
    create: {
      schoolId: input.schoolId,
      authUserId,
      email: input.email,
      displayName: input.displayName,
      status: "ACTIVE",
    },
  });

  const role = await prisma.role.upsert({
    where: { key: input.role },
    update: {},
    create: { key: input.role, name: input.role },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });

  await recordAuditEvent({
    schoolId: input.schoolId,
    action: "USER_PROVISIONED",
    entityType: "USER",
    entityId: user.id,
    newValue: { email: input.email, roles: [input.role] },
  });

  return { user, password, authUserId };
}
