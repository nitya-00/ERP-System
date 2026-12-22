import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./teachers.controller.js";

export const teachersRouter = Router();

teachersRouter.use(authenticate);

const manageTeachers = authorizePermissions(PERMISSIONS.TEACHERS_MANAGE);
const manageAssignments = authorizePermissions(PERMISSIONS.TEACHER_ASSIGNMENTS_MANAGE);

teachersRouter.get("/", manageTeachers, controller.getList);
/** Registered before "/:id" so `me` is never parsed as a teacher id. */
teachersRouter.get("/me", controller.getMe);
teachersRouter.post("/", manageTeachers, controller.postTeacher);
teachersRouter.get("/:id", manageTeachers, controller.getTeacher);
teachersRouter.patch("/assignments/:assignmentId", manageAssignments, controller.patchAssignment);
teachersRouter.patch("/:id", manageTeachers, controller.patchTeacher);
teachersRouter.post("/:id/login", manageTeachers, controller.postTeacherLogin);
teachersRouter.post("/:id/assignments", manageAssignments, controller.postAssignment);
