import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { getCurrentUser, postDevSignIn } from "./auth.controller.js";

export const authRouter = Router();

authRouter.get("/me", authenticate, getCurrentUser);
// Local development sign-in. devSignIn answers 404 unless ALLOW_DEV_LOGIN is
// set and NODE_ENV is not production; the mount already applies authRateLimit.
authRouter.post("/dev-login", postDevSignIn);
