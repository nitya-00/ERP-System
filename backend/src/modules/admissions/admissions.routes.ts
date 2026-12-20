import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./admissions.controller.js";

export const admissionsRouter = Router();

admissionsRouter.use(authenticate);

const manage = authorizePermissions(PERMISSIONS.ADMIN_ADMISSIONS_MANAGE);

admissionsRouter.get("/", manage, controller.getList);
admissionsRouter.post("/", manage, controller.postApplication);
admissionsRouter.get("/:id", manage, controller.getApplication);
admissionsRouter.patch("/:id", manage, controller.patchApplication);
admissionsRouter.post("/:id/transition", manage, controller.postTransition);
admissionsRouter.post("/:id/enrol", manage, controller.postEnrol);
