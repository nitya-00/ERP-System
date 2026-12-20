import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./fees.controller.js";

export const feesRouter = Router();

feesRouter.use(authenticate);

const manage = authorizePermissions(PERMISSIONS.ADMIN_FEES_MANAGE);

// Structures and invoice generation are administrative; invoice reads are
// scoped in the service (a parent only ever reaches their own children).
feesRouter.get("/structures", manage, controller.getStructures);
feesRouter.post("/structures", manage, controller.postStructure);
feesRouter.get("/structures/:id", manage, controller.getStructure);
feesRouter.patch("/structures/:id", manage, controller.patchStructure);
feesRouter.post("/structures/:id/invoices", manage, controller.postGenerate);

feesRouter.get("/invoices", controller.getInvoices);
feesRouter.get("/invoices/:id", controller.getInvoice);
feesRouter.post("/invoices/:id/payments", manage, controller.postPayment);

/** A parent's own fee picture: linked children's invoices with balances. */
export const childFeesRouter = Router();

childFeesRouter.get(
  "/",
  authenticate,
  authorizePermissions(PERMISSIONS.FEE_VIEW_SELF),
  controller.getChildFees,
);
