import type { Request, Response } from "express";
import { z } from "zod";
import { success } from "../../common/utils/api-response.js";
import { devSignIn } from "./auth.service.js";

const devSignInSchema = z.object({
  email: z.string().trim().email("A valid email address is required."),
  password: z.string().min(1, "Password is required.").max(200),
});

export function getCurrentUser(req: Request, res: Response) {
  return success(res, req.user);
}

export async function postDevSignIn(req: Request, res: Response) {
  const { email, password } = devSignInSchema.parse(req.body);
  return success(res, await devSignIn(email, password));
}
