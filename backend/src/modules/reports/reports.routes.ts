import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizeRoles } from "../../middleware/authorization.middleware.js";
import { requireFinanceVault } from "../../middleware/finance-vault.middleware.js";
import * as controller from "./reports.controller.js";

export const reportsRouter = Router();

// Exports are an office action: every row of every report is school-wide data,
// so only administrators may run them.
reportsRouter.use(authenticate, authorizeRoles("ADMIN"));

reportsRouter.get("/students", controller.getStudents);
reportsRouter.get("/attendance", controller.getAttendance);
// The fees export carries money figures — same vault as the fee routes.
reportsRouter.get("/fees", requireFinanceVault, controller.getFees);
reportsRouter.get("/results", controller.getResults);
