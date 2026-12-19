import { AttendanceStatus } from "@prisma/client";
import { z } from "zod";
import { id, optionalText } from "../../common/validators/primitives.js";

const recordSchema = z.object({
  studentId: id,
  status: z.nativeEnum(AttendanceStatus),
  note: optionalText(200),
});

export const saveSessionSchema = z.object({
  academicYearId: id,
  classId: id,
  sectionId: id,
  date: z.coerce.date(),
  records: z.array(recordSchema).min(1, "At least one student must be marked.").max(300),
});

/** Updating an existing register replaces its rows: one status per student. */
export const updateSessionSchema = z.object({ records: saveSessionSchema.shape.records });

export const sessionQuerySchema = z.object({
  classId: id.optional(),
  sectionId: id.optional(),
  academicYearId: id.optional(),
  date: z.coerce.date().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const rosterQuerySchema = z.object({
  sectionId: id,
  academicYearId: id,
  date: z.coerce.date().optional(),
});

export const idParamSchema = z.object({ id });
