import { Router } from "express";
import { PERMISSIONS } from "../../common/constants/roles.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authorizePermissions } from "../../middleware/authorization.middleware.js";
import * as controller from "./exams.controller.js";

export const examsRouter = Router();

examsRouter.use(authenticate);

const manage = authorizePermissions(PERMISSIONS.ADMIN_EXAMS_MANAGE);

// Listing exams and sheets is open to any signed-in user: the service only
// ever returns the sheets a teacher could mark themselves.
examsRouter.get("/", controller.getList);
examsRouter.get("/:id", controller.getExam);
examsRouter.get("/:id/sheets", controller.getSheets);

examsRouter.post("/", manage, controller.postExam);
examsRouter.patch("/:id", manage, controller.patchExam);
examsRouter.post("/:id/sheets", manage, controller.postSheet);

// Marks entry and the workflow: the service enforces DRAFT-only editing and
// per-sheet scope (assigned teacher or admin), so these are session-gated
// rather than permission-gated.
examsRouter.get("/sheets/:sheetId", controller.getSheet);
examsRouter.put(
  "/sheets/:sheetId/marks",
  authorizePermissions(PERMISSIONS.MARKS_UPDATE),
  controller.putMarks,
);
examsRouter.post("/sheets/:sheetId/transition", controller.postTransition);

/**
 * The school's grading scale: every signed-in portal reads it (grades are
 * shown to teachers and parents too), only admins may replace or reset it.
 */
export const gradeScaleRouter = Router();

gradeScaleRouter.use(authenticate);
gradeScaleRouter.get("/", controller.getGradeScale);
gradeScaleRouter.put("/", manage, controller.putGradeScale);
gradeScaleRouter.delete("/", manage, controller.deleteGradeScale);

/** A parent's published results for their own children. */
export const resultsRouter = Router();

resultsRouter.get(
  "/children",
  authenticate,
  authorizePermissions(PERMISSIONS.RESULT_VIEW_SELF),
  controller.getChildResults,
);
