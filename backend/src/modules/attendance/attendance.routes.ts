import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./attendance.controller.js";

export const attendanceRouter = Router();

attendanceRouter.use(authenticate);

// Reads are scoped in the service: a teacher only ever receives the sections
// they teach, and a parent's own children arrive through /children.
attendanceRouter.get("/sessions", controller.getList);
attendanceRouter.get("/sessions/:id", controller.getSession);
attendanceRouter.get("/roster", controller.getRoster);
attendanceRouter.get("/children", authorizePermissions(PERMISSIONS.ATTENDANCE_VIEW_SELF), controller.getChildren);

attendanceRouter.post("/sessions", authorizePermissions(PERMISSIONS.ATTENDANCE_CREATE), controller.postSession);
attendanceRouter.patch("/sessions/:id", authorizePermissions(PERMISSIONS.ATTENDANCE_UPDATE), controller.patchSession);
