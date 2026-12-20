import { Router } from "express";
import { success } from "../common/utils/api-response.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { academicsRouter } from "../modules/academics/academics.routes.js";
import { teachersRouter } from "../modules/teachers/teachers.routes.js";
import { studentsRouter, childrenRouter } from "../modules/students/students.routes.js";
import { guardiansRouter } from "../modules/guardians/guardians.routes.js";
import { attendanceRouter } from "../modules/attendance/attendance.routes.js";
import { admissionsRouter } from "../modules/admissions/admissions.routes.js";
import { examsRouter, resultsRouter } from "../modules/exams/exams.routes.js";

export const v1Router = Router();

v1Router.get("/", (_req, res) => {
  return success(res, { version: "v1", status: "identity-ready" });
});

v1Router.use("/auth", authRouter);
v1Router.use("/academics", academicsRouter);
v1Router.use("/teachers", teachersRouter);
v1Router.use("/students", studentsRouter);
v1Router.use("/children", childrenRouter);
v1Router.use("/guardians", guardiansRouter);
v1Router.use("/attendance", attendanceRouter);
v1Router.use("/admissions", admissionsRouter);
v1Router.use("/exams", examsRouter);
v1Router.use("/results", resultsRouter);

// Domain routers mount here as their approved implementation phases begin.
