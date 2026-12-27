import { ExamStatus } from "@prisma/client";
import { z } from "zod";
import { emptyToNull, id, named, optionalText } from "../../common/validators/primitives.js";

export const createExamSchema = z.object({
  academicYearId: id,
  termId: id.nullish(),
  name: named(80),
  description: optionalText(500),
  examDate: emptyToNull(z.coerce.date()),
});

export const updateExamSchema = createExamSchema.partial();

/** A sheet is one exam's marks for one section and subject. */
export const createSheetSchema = z
  .object({
    sectionId: id,
    subjectId: id,
    maxMarks: z.coerce.number().int().min(1).max(1000),
    passMarks: z.coerce.number().int().min(0).max(1000),
  })
  .refine((value) => value.passMarks <= value.maxMarks, {
    message: "Pass marks cannot exceed maximum marks.",
    path: ["passMarks"],
  });

export const markEntrySchema = z.object({
  studentId: id,
  /** null means "not entered yet"; an absent student may legitimately stay null. */
  marksObtained: z.coerce.number().min(0).nullable(),
  note: optionalText(200),
});

export const saveMarksSchema = z
  .object({ marks: z.array(markEntrySchema).min(1, "Enter at least one mark.").max(300) })
  .refine((value) => value.marks.length === new Set(value.marks.map(({ studentId }) => studentId)).size, {
    message: "A student can only appear once in a marks sheet.",
    path: ["marks"],
  });

export const transitionSheetSchema = z.object({
  status: z.nativeEnum(ExamStatus),
  note: optionalText(500),
});

/** One band of a configurable grade scale: label + inclusive minimum percentage. */
export const gradeBandSchema = z.object({
  label: named(20),
  minPercent: z.coerce.number().min(0).max(100),
  gpa: z.coerce.number().min(0).max(10).nullable().optional(),
});

export const upsertGradeScaleSchema = z
  .object({
    name: named(60),
    bands: z.array(gradeBandSchema).min(1, "Add at least one grade band.").max(20),
  })
  .superRefine((value, ctx) => {
    const labels = new Set<string>();
    for (const [index, band] of value.bands.entries()) {
      const key = band.label.toLowerCase();
      if (labels.has(key)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bands", index, "label"], message: "Each grade needs a unique label." });
      }
      labels.add(key);
    }
    const minimums = new Set(value.bands.map((band) => band.minPercent));
    if (minimums.size !== value.bands.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bands"], message: "Each band needs a distinct minimum percentage." });
    }
    if (!value.bands.some((band) => band.minPercent === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bands"], message: "One band must start at 0% so every score maps to a grade." });
    }
  });

export const listExamsQuerySchema = z.object({
  academicYearId: id.optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listSheetsQuerySchema = z.object({
  status: z.nativeEnum(ExamStatus).optional(),
  sectionId: id.optional(),
  subjectId: id.optional(),
});

export const idParamSchema = z.object({ id });
export const sheetParamSchema = z.object({ sheetId: id });
