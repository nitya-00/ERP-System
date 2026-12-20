import { z } from "zod";
import { id } from "../../common/validators/primitives.js";

export const studentsReportQuerySchema = z.object({
  classId: id.optional(),
  sectionId: id.optional(),
  academicYearId: id.optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export const attendanceReportQuerySchema = z.object({
  academicYearId: id,
  sectionId: id.optional(),
  classId: id.optional(),
  from: z.coerce.date(),
  to: z.coerce.date(),
});

export const feesReportQuerySchema = z.object({
  academicYearId: id.optional(),
  /** "defaulters" reports only overdue balances; omit for every invoice. */
  view: z.enum(["invoices", "defaulters"]).default("invoices"),
});

export const resultsReportQuerySchema = z.object({
  examId: id,
  sectionId: id.optional(),
});
