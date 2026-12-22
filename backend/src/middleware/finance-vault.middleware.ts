import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { AppError } from "../common/errors/app-error.js";

/**
 * The finance vault: money figures (totals collected, pending, overdue,
 * receipts, fee structures) only leave the server for callers that present a
 * vault token minted by `POST /auth/vault` with the shared `VAULT_PASSWORD`.
 *
 * The password itself is the signing key (SHA-256 derived), so only someone
 * who knows it can mint or verify a token — and every failure answers with
 * the same VAULT_REQUIRED error, without saying why.
 */
const VAULT_ISSUER = "school-erp-vault";
const VAULT_PURPOSE = "finance-vault";
const VAULT_HEADER = "x-vault-token";
/** Sessions are memory-only in the browser, so a short life costs nothing. */
const VAULT_TTL_SECONDS = 30 * 60;

function vaultPassword(): string | undefined {
  const password = process.env.VAULT_PASSWORD;
  return password && password.length >= 8 ? password : undefined;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Derived from the password: no second secret to manage, none to leak. */
function vaultKey(): Uint8Array | undefined {
  const password = vaultPassword();
  return password ? new Uint8Array(digest(password)) : undefined;
}

const LOCKED_MESSAGE =
  "The finance vault is locked. Enter the vault password to view money figures.";

export type VaultSession = { vaultToken: string; expiresAt: string };

/**
 * Verifies the shared vault password in constant time (fixed-length digests)
 * and issues a short-lived HS256 vault token. Answers 404 when the vault is
 * not configured, as if the route does not exist.
 */
export async function unlockFinanceVault(
  password: string,
  ttlSeconds: number = VAULT_TTL_SECONDS,
): Promise<VaultSession> {
  const expected = vaultPassword();
  const key = vaultKey();
  if (!expected || !key) {
    throw new AppError(
      "VAULT_NOT_CONFIGURED",
      "The finance vault is not configured. Set VAULT_PASSWORD on the server.",
      404,
    );
  }

  if (!timingSafeEqual(digest(password), digest(expected))) {
    throw new AppError("INVALID_VAULT_PASSWORD", "That vault password is incorrect.", 401);
  }

  const vaultToken = await new SignJWT({ purpose: VAULT_PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(VAULT_ISSUER)
    .setIssuedAt()
    .setExpirationTime(new Date(Date.now() + ttlSeconds * 1000))
    .sign(key);

  return {
    vaultToken,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
  };
}

/** Throws VAULT_REQUIRED (403) for missing, invalid or expired tokens. */
export async function verifyFinanceVault(token: string): Promise<void> {
  const key = vaultKey();
  if (!key) throw new AppError("VAULT_REQUIRED", LOCKED_MESSAGE, 403);
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer: VAULT_ISSUER,
    });
    if (payload.purpose !== VAULT_PURPOSE) throw new Error("wrong purpose");
  } catch {
    throw new AppError("VAULT_REQUIRED", LOCKED_MESSAGE, 403);
  }
}

/** Route middleware: session first (authenticate), then the vault token. */
export async function requireFinanceVault(req: Request, _res: Response, next: NextFunction) {
  const token = req.header(VAULT_HEADER);
  if (!token) {
    next(new AppError("VAULT_REQUIRED", LOCKED_MESSAGE, 403));
    return;
  }
  try {
    await verifyFinanceVault(token);
    next();
  } catch (error) {
    next(error);
  }
}
