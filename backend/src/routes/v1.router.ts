import { Router } from "express";
import { success } from "../common/utils/api-response.js";
import { authRateLimit } from "../middleware/rate-limit.middleware.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { academicsRouter } from "../modules/academics/academics.routes.js";
import { teachersRouter } from "../modules/teachers/teachers.routes.js";
import { staffRouter } from "../modules/staff/staff.routes.js";
import { leaveRouter } from "../modules/leave/leave.routes.js";
import { payrollRouter } from "../modules/payroll/payroll.routes.js";
import { studentsRouter, childrenRouter } from "../modules/students/students.routes.js";
import { guardiansRouter } from "../modules/guardians/guardians.routes.js";
import { attendanceRouter } from "../modules/attendance/attendance.routes.js";
import { admissionsRouter } from "../modules/admissions/admissions.routes.js";
import { examsRouter, resultsRouter, gradeScaleRouter } from "../modules/exams/exams.routes.js";
import { feesRouter, childFeesRouter } from "../modules/fees/fees.routes.js";
import { noticesRouter, notificationsRouter } from "../modules/notices/notices.routes.js";
import { reportsRouter } from "../modules/reports/reports.routes.js";

export const v1Router = Router();

v1Router.get("/", (_req, res) => {
  return success(res, { version: "v1", status: "identity-ready" });
});

v1Router.use("/auth", authRouter);
v1Router.use("/academics", academicsRouter);
v1Router.use("/teachers", teachersRouter);
v1Router.use("/staff", staffRouter);
v1Router.use("/leave", leaveRouter);
v1Router.use("/payroll", payrollRouter);
v1Router.use("/students", studentsRouter);
v1Router.use("/children", childrenRouter);
v1Router.use("/guardians", guardiansRouter);
v1Router.use("/attendance", attendanceRouter);
v1Router.use("/admissions", admissionsRouter);
v1Router.use("/exams", examsRouter);
v1Router.use("/grades", gradeScaleRouter);
v1Router.use("/results", resultsRouter);
// feesRouter falls through for /fees/children, which childFeesRouter serves.
v1Router.use("/fees", feesRouter);
v1Router.use("/fees", childFeesRouter);
v1Router.use("/notices", noticesRouter);
v1Router.use("/notifications", notificationsRouter);
v1Router.use("/reports", reportsRouter);

// Domain routers mount here as their approved implementation phases begin.
