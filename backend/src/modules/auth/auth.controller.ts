import type { Request, Response } from "express";
import { z } from "zod";
import { success } from "../../common/utils/api-response.js";
import { devSignIn, updateOwnProfile } from "./auth.service.js";
import { unlockFinanceVault } from "../../middleware/finance-vault.middleware.js";
import { updateProfileSchema } from "./auth.schema.js";

const devSignInSchema = z.object({
  email: z.string().trim().email("A valid email address is required."),
  password: z.string().min(1, "Password is required.").max(200),
});

const vaultUnlockSchema = z.object({
  password: z.string().min(1, "Vault password is required.").max(200),
});

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export function getCurrentUser(req: Request, res: Response) {
  return success(res, req.user);
}

/** Maintain your own profile (display name + phone); audited server-side. */
export async function patchCurrentUser(req: Request, res: Response) {
  const input = updateProfileSchema.parse(req.body);
  const updated = await updateOwnProfile(actor(req), input, req);
  return success(res, updated);
}

export async function postDevSignIn(req: Request, res: Response) {
  const { email, password } = devSignInSchema.parse(req.body);
  return success(res, await devSignIn(email, password));
}

/** Exchanges the shared finance-vault password for a short-lived vault token. */
export async function postUnlockVault(req: Request, res: Response) {
  const { password } = vaultUnlockSchema.parse(req.body);
  return success(res, await unlockFinanceVault(password));
}
