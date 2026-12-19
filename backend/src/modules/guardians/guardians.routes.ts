import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions, authorizeRoles } from "../../middleware/authorization.middleware.js";
import * as controller from "./guardians.controller.js";

export const guardiansRouter = Router();

guardiansRouter.use(authenticate);

const canView = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_VIEW);
const canCreate = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_CREATE);
const canUpdate = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_UPDATE);

guardiansRouter.get("/", canView, controller.getList);
guardiansRouter.post("/", canCreate, controller.postGuardian);
guardiansRouter.patch("/:id", canUpdate, controller.patchGuardian);
// Creating a parent account is an administrator action, not a student-data one.
guardiansRouter.post("/:id/login", authorizeRoles("ADMIN"), controller.postGuardianLogin);
