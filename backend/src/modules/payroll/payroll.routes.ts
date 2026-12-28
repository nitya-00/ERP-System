import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import { requireFinanceVault } from "../../middleware/finance-vault.middleware.js";
import * as controller from "./payroll.controller.js";

export const payrollRouter = Router();

payrollRouter.use(authenticate);

/**
 * Payroll is the money of the payroll: every route needs PAYROLL_MANAGE
 * (admin only) *and* the finance-vault token, so salary figures stay locked
 * until the vault password is entered — same gate as fees.
 */
const manage = authorizePermissions(PERMISSIONS.PAYROLL_MANAGE);
const vault = requireFinanceVault;
const gate = [manage, vault];

payrollRouter.get("/structures", ...gate, controller.getStructures);
payrollRouter.post("/structures", ...gate, controller.postStructure);
payrollRouter.patch("/structures/:id", ...gate, controller.patchStructure);

payrollRouter.get("/runs", ...gate, controller.getRuns);
payrollRouter.post("/runs", ...gate, controller.postRun);
payrollRouter.get("/runs/:id", ...gate, controller.getRun);
payrollRouter.patch("/runs/:id", ...gate, controller.patchRun);
payrollRouter.post("/runs/:id/regenerate", ...gate, controller.postRegenerate);

payrollRouter.patch("/payslips/:id", ...gate, controller.patchPayslip);
