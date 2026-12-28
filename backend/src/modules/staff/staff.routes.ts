import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./staff.controller.js";

export const staffRouter = Router();

staffRouter.use(authenticate);

/**
 * Staff are person records with no portal login, so there is no `/me` or
 * login-provisioning route here — unlike teachers.
 */
const manageStaff = authorizePermissions(PERMISSIONS.STAFF_MANAGE);

staffRouter.get("/", manageStaff, controller.getList);
staffRouter.post("/", manageStaff, controller.postStaff);
staffRouter.get("/:id", manageStaff, controller.getStaff);
staffRouter.patch("/:id", manageStaff, controller.patchStaff);
