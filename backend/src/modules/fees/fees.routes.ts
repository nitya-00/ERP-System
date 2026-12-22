import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import { requireFinanceVault } from "../../middleware/finance-vault.middleware.js";
import * as controller from "./fees.controller.js";

export const feesRouter = Router();

feesRouter.use(authenticate);

const manage = authorizePermissions(PERMISSIONS.ADMIN_FEES_MANAGE);

/**
 * Every administrative fee route sits behind the finance vault: totals,
 * dues, receipts and fee amounts only reach a caller holding a token from
 * POST /auth/vault (the shared VAULT_PASSWORD). Parents' own fee picture
 * lives on childFeesRouter below and is deliberately not gated.
 */
const vault = requireFinanceVault;

// Structures and invoice generation are administrative; invoice reads are
// scoped in the service (a parent only ever reaches their own children).
feesRouter.get("/structures", manage, vault, controller.getStructures);
feesRouter.post("/structures", manage, vault, controller.postStructure);
feesRouter.get("/structures/:id", manage, vault, controller.getStructure);
feesRouter.patch("/structures/:id", manage, vault, controller.patchStructure);
feesRouter.post("/structures/:id/invoices", manage, vault, controller.postGenerate);

feesRouter.get("/invoices", vault, controller.getInvoices);
feesRouter.get("/invoices/:id", vault, controller.getInvoice);
feesRouter.post("/invoices/:id/payments", manage, vault, controller.postPayment);

/** A parent's own fee picture: linked children's invoices with balances. */
export const childFeesRouter = Router();

childFeesRouter.get(
  "/",
  authenticate,
  authorizePermissions(PERMISSIONS.FEE_VIEW_SELF),
  controller.getChildFees,
);
