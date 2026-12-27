import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./students.controller.js";

export const studentsRouter = Router();

studentsRouter.use(authenticate);

const canView = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_VIEW);
const canCreate = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_CREATE);
const canUpdate = authorizePermissions(PERMISSIONS.ADMIN_STUDENT_UPDATE);

studentsRouter.get("/", canView, controller.getList);
studentsRouter.post("/", canCreate, controller.postStudent);
// Bulk year-end promotion of a class's roster into the next year.
studentsRouter.post("/promotions", canUpdate, controller.postPromotion);
// Reads are not permission-gated: the service decides per student whether this
// viewer may see it, so teachers and parents reach only their own records.
studentsRouter.get("/:id", controller.getStudent);
studentsRouter.patch("/:id", canUpdate, controller.patchStudent);
studentsRouter.post("/:id/enrollments", canUpdate, controller.postEnrollment);
studentsRouter.post("/:id/guardians", canUpdate, controller.postGuardianLink);
studentsRouter.delete("/:id/guardians/:guardianId", canUpdate, controller.deleteGuardianLink);

/** A parent's own children: every row comes back through the GuardianStudent link. */
export const childrenRouter = Router();

childrenRouter.get(
  "/",
  authenticate,
  authorizePermissions(PERMISSIONS.CHILDREN_VIEW_SELF),
  controller.getChildren,
);
