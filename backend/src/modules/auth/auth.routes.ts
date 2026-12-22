import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authRateLimit } from "../../middleware/rate-limit.middleware.js";
import { getCurrentUser, patchCurrentUser, postDevSignIn, postUnlockVault } from "./auth.controller.js";

export const authRouter = Router();

// Session reads ride the general API budget — a page reload counts against
// 300/15min, not the tight credential budget.
authRouter.get("/me", authenticate, getCurrentUser);
authRouter.patch("/me", authenticate, patchCurrentUser);
// Local development sign-in. devSignIn answers 404 unless ALLOW_DEV_LOGIN is
// set and NODE_ENV is not production; the tight limit wraps the guessing surface.
authRouter.post("/dev-login", authRateLimit, postDevSignIn);
// Finance vault unlock: the shared VAULT_PASSWORD is a credential, so it
// rides the same tight budget as sign-in. Answers 404 when not configured.
authRouter.post("/vault", authRateLimit, postUnlockVault);
