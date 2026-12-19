import { Router } from "express";
import { success } from "../common/utils/api-response.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { academicsRouter } from "../modules/academics/academics.routes.js";
import { teachersRouter } from "../modules/teachers/teachers.routes.js";

export const v1Router = Router();

v1Router.get("/", (_req, res) => {
  return success(res, { version: "v1", status: "identity-ready" });
});

v1Router.use("/auth", authRouter);
v1Router.use("/academics", academicsRouter);
v1Router.use("/teachers", teachersRouter);

// Domain routers mount here as their approved implementation phases begin.
