import { createHash, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { SignJWT, createRemoteJWKSet, jwtVerify } from "jose";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { ROLES, type Role } from "../../common/constants/roles.js";
import { devLoginEnabled, env } from "../../config/env.js";
import { recordSuccessfulLogin, findUserByAuthUserId, findUserByEmail, updateUserProfile } from "../users/users.repository.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import type { UpdateProfileInput } from "./auth.schema.js";

type VerifiedToken = { authUserId: string; email?: string };
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

const DEV_ISSUER = "school-erp-dev";
const DEV_TOKEN_TTL = "8h";

function configuredIssuer() {
  if (!env.SUPABASE_JWT_ISSUER) {
    throw new AppError("AUTH_NOT_CONFIGURED", "Supabase JWT verification is not configured.", 503);
  }
  return env.SUPABASE_JWT_ISSUER.replace(/\/$/, "");
}

function devSecret(): Uint8Array | undefined {
  const secret = process.env.DEV_LOGIN_SECRET;
  return secret && secret.length >= 32 ? new TextEncoder().encode(secret) : undefined;
}

/** Dev sign-in is only real when enabled, non-production, and fully configured. */
function devLoginConfigured(): boolean {
  return devLoginEnabled() && Boolean(devSecret()) && Boolean(process.env.DEV_LOGIN_PASSWORD);
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export async function verifyAccessToken(token: string): Promise<VerifiedToken> {
  // Locally issued dev tokens are HS256 with their own issuer; Supabase tokens
  // are ES256 and fall straight through to the JWKS path below.
  const secret = devLoginConfigured() ? devSecret() : undefined;
  if (secret) {
    try {
      const { payload } = await jwtVerify(token, secret, {
        algorithms: ["HS256"],
        issuer: DEV_ISSUER,
        audience: env.SUPABASE_JWT_AUDIENCE,
      });
      if (payload.sub) {
        return { authUserId: payload.sub, email: typeof payload.email === "string" ? payload.email : undefined };
      }
    } catch {
      /* not a dev token — try the Supabase path */
    }
  }

  const issuer = configuredIssuer();
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  let payload: Awaited<ReturnType<typeof jwtVerify>>["payload"];
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: env.SUPABASE_JWT_AUDIENCE,
    }));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("INVALID_TOKEN", "The access token is invalid or expired.", 401);
  }

  if (!payload.sub) {
    throw new AppError("INVALID_TOKEN", "The access token does not identify a user.", 401);
  }
  return { authUserId: payload.sub, email: typeof payload.email === "string" ? payload.email : undefined };
}

export async function resolveAuthenticatedUser(token: string): Promise<AuthenticatedUser> {
  const tokenUser = await verifyAccessToken(token);
  const user = await findUserByAuthUserId(tokenUser.authUserId);

  if (!user) throw new AppError("ERP_USER_NOT_FOUND", "This account is not provisioned for the ERP.", 403);
  if (user.status !== "ACTIVE") throw new AppError("ACCOUNT_INACTIVE", "This ERP account is not active.", 403);

  const roles = user.roles
    .map(({ role }) => role.key)
    .filter((role): role is Role => (ROLES as readonly string[]).includes(role));
  const permissions = [...new Set(user.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.key)))];

  if (roles.length === 0) throw new AppError("ERP_ROLE_NOT_ASSIGNED", "This account has no ERP role assigned.", 403);

  const isNewSession = !user.lastLoginAt || Date.now() - user.lastLoginAt.getTime() > 5 * 60 * 1000;
  await recordSuccessfulLogin(user.id);
  if (isNewSession) {
    await recordAuditEvent({
      schoolId: user.schoolId,
      actorId: user.id,
      action: "AUTH_SESSION_VERIFIED",
      entityType: "USER",
      entityId: user.id,
    });
  }

  return {
    id: user.id,
    schoolId: user.schoolId,
    authUserId: user.authUserId,
    email: user.email,
    displayName: user.displayName,
    phone: user.phone ?? null,
    roles,
    permissions,
  };
}

/**
 * A signed-in user maintains their own profile (display name + phone).
 * Sensitive change: every update lands in the audit trail with the actor.
 */
export async function updateOwnProfile(
  user: AuthenticatedUser,
  input: UpdateProfileInput,
  request: Request,
): Promise<{ displayName: string | null; phone: string | null }> {
  const updated = await updateUserProfile(user.id, {
    ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
  });

  await recordAuditEvent({
    schoolId: user.schoolId,
    actorId: user.id,
    action: "USER_PROFILE_UPDATED",
    entityType: "USER",
    entityId: user.id,
    newValue: { displayName: updated.displayName, phone: updated.phone },
    request,
  });

  return updated;
}

/**
 * Local development sign-in: verifies the shared dev password with a
 * constant-time comparison of fixed-length digests, then issues a short-lived
 * HS256 token shaped like a Supabase one (same audience, subject = the ERP
 * user's authUserId) so `/auth/me` and every downstream scope check work
 * exactly as they do with real sign-in. Refused when dev login is not
 * enabled — the route answers 404 as if it does not exist.
 */
export async function devSignIn(email: string, password: string): Promise<{ accessToken: string }> {
  const secret = devLoginConfigured() ? devSecret() : undefined;
  if (!secret) {
    throw new AppError("NOT_FOUND", "Route not found: POST /api/v1/auth/dev-login", 404);
  }

  // Password first, in constant time — the account lookup only runs once the
  // shared secret matches, and every failure answers with the same message.
  const expected = process.env.DEV_LOGIN_PASSWORD!;
  if (!timingSafeEqual(digest(password), digest(expected))) {
    throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }

  const user = await findUserByEmail(email.trim());
  if (!user || user.status !== "ACTIVE") {
    throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }

  const accessToken = await new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.authUserId)
    .setIssuer(DEV_ISSUER)
    .setAudience(env.SUPABASE_JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(DEV_TOKEN_TTL)
    .sign(secret);

  await recordAuditEvent({
    schoolId: user.schoolId,
    actorId: user.id,
    action: "AUTH_DEV_LOGIN",
    entityType: "USER",
    entityId: user.id,
  });

  return { accessToken };
}
