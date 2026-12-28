import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./leave.controller.js";

export const leaveRouter = Router();

leaveRouter.use(authenticate);

const applySelf = authorizePermissions(PERMISSIONS.LEAVE_APPLY_SELF);
const manage = authorizePermissions(PERMISSIONS.LEAVE_MANAGE);

/** Registered before "/:id/..." so `mine` is never parsed as an id. */
leaveRouter.get("/mine", applySelf, controller.getMine);
leaveRouter.post("/mine", applySelf, controller.postMine);

leaveRouter.get("/", manage, controller.getList);
leaveRouter.post("/", manage, controller.postRecord);
leaveRouter.post("/:id/decision", manage, controller.postDecision);
/** Owners withdraw their own pending request; the service allows admins through too. */
leaveRouter.post("/:id/cancel", applySelf, controller.postCancel);
