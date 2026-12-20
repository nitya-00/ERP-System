import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./notices.controller.js";

export const noticesRouter = Router();

noticesRouter.use(authenticate);

const create = authorizePermissions(PERMISSIONS.ADMIN_NOTICES_CREATE);

// Reading is scoped in the service: each viewer only receives notices whose
// audience names their role, their class/section, or their children's.
noticesRouter.get("/", controller.getList);
noticesRouter.get("/:id", controller.getNotice);

noticesRouter.post("/", create, controller.postNotice);
noticesRouter.patch("/:id", create, controller.patchNotice);
noticesRouter.post("/:id/publish", create, controller.postPublish);
noticesRouter.post("/:id/archive", create, controller.postArchive);

/** Everyone's own inbox: created when a published notice targets them. */
export const notificationsRouter = Router();

notificationsRouter.get("/", authenticate, controller.getNotifications);
notificationsRouter.post("/read-all", authenticate, controller.postReadAll);
notificationsRouter.post("/:notificationId/read", authenticate, controller.postRead);
