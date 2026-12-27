import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./exams.repository.js";
import {
  availableSheetTransitions,
  canEnterMarks,
  canTransition,
  gradeFor,
  summarizeSheet,
  type ExamStatusValue,
  type GradeBandValue,
  type SheetViewer,
} from "./exams.scope.js";
import type {
  createExamSchema,
  createSheetSchema,
  listExamsQuerySchema,
  listSheetsQuerySchema,
  saveMarksSchema,
  transitionSheetSchema,
  updateExamSchema,
  upsertGradeScaleSchema,
} from "./exams.schema.js";

type Actor = AuthenticatedUser;
type CreateExam = z.infer<typeof createExamSchema>;
type UpdateExam = z.infer<typeof updateExamSchema>;
type CreateSheet = z.infer<typeof createSheetSchema>;
type SaveMarks = z.infer<typeof saveMarksSchema>;
type Transition = z.infer<typeof transitionSheetSchema>;
type ListExams = z.infer<typeof listExamsQuerySchema>;
type ListSheets = z.infer<typeof listSheetsQuerySchema>;
type UpsertScale = z.infer<typeof upsertGradeScaleSchema>;

function missing(entity: string): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

async function viewerFor(actor: Actor): Promise<SheetViewer> {
  const teacherAssignments = actor.roles.includes("TEACHER")
    ? await repo.findTeacherAssignments(actor.schoolId, actor.id)
    : [];
  return { roles: actor.roles, teacherAssignments };
}

/** The school's configured bands, or null while the built-in default applies. */
async function activeBands(schoolId: string): Promise<GradeBandValue[] | null> {
  const scale = await repo.findActiveGradeScale(schoolId);
  if (!scale) return null;
  return scale.bands.map(({ label, minPercent }) => ({ label, minPercent }));
}

function withGrades<
  T extends {
    status: string;
    maxMarks: number;
    passMarks: number;
    marks: Array<{ marksObtained: unknown }>;
  },
>(sheet: T, bands: GradeBandValue[] | null) {
  const marks = sheet.marks.map((mark) => {
    const obtained = mark.marksObtained === null ? null : Number(mark.marksObtained);
    return { ...mark, marksObtained: obtained, result: gradeFor(obtained, sheet.maxMarks, sheet.passMarks, bands) };
  });
  return {
    ...sheet,
    marks,
    summary: summarizeSheet(
      marks.map(({ marksObtained }) => marksObtained),
      sheet.maxMarks,
      sheet.passMarks,
    ),
    availableTransitions: availableSheetTransitions(sheet.status as ExamStatusValue),
  };
}

/* ---------------------------------- exams --------------------------------- */

export async function list(actor: Actor, query: ListExams) {
  const page = await repo.listExams(actor.schoolId, query);
  return { items: page.rows, total: page.total, page: page.page, limit: page.limit };
}

export async function read(actor: Actor, id: string) {
  const exam = await repo.getExam(actor.schoolId, id);
  if (!exam) missing("Exam");
  return exam;
}

export async function create(actor: Actor, input: CreateExam, request: Request) {
  const [academicYear, term] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, input.academicYearId),
    input.termId ? repo.getTerm(actor.schoolId, input.termId) : Promise.resolve(null),
  ]);
  if (!academicYear) missing("Academic year");
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; exams cannot be created in it.", 400);
  }
  if (input.termId && !term) missing("Term");
  if (term && term.academicYearId !== input.academicYearId) {
    throw new AppError("VALIDATION_ERROR", "That term belongs to a different academic year.", 400);
  }
  if (await repo.findExamByName(actor.schoolId, input.academicYearId, input.name)) {
    throw new AppError("CONFLICT", "An exam with that name already exists in this academic year.", 409);
  }

  const { examDate, ...fields } = input;
  const exam = await getPrisma().exam.create({
    data: { ...fields, schoolId: actor.schoolId, examDate: examDate ?? null },
    include: { academicYear: true, term: true },
  });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "EXAM_CREATED",
    entityType: "EXAM",
    entityId: exam.id,
    newValue: { name: exam.name, academicYearId: exam.academicYearId },
    request,
  });
  return exam;
}

export async function update(actor: Actor, id: string, input: UpdateExam, request: Request) {
  const existing = await repo.getExam(actor.schoolId, id);
  if (!existing) missing("Exam");
  if (input.academicYearId || input.termId) {
    const academicYearId = input.academicYearId ?? existing.academicYearId;
    const [academicYear, term] = await Promise.all([
      repo.getAcademicYear(actor.schoolId, academicYearId),
      input.termId ? repo.getTerm(actor.schoolId, input.termId) : Promise.resolve(null),
    ]);
    if (!academicYear) missing("Academic year");
    if (input.termId && !term) missing("Term");
    if (term && term.academicYearId !== academicYearId) {
      throw new AppError("VALIDATION_ERROR", "That term belongs to a different academic year.", 400);
    }
  }
  if (input.name && input.name !== existing.name) {
    const clash = await repo.findExamByName(actor.schoolId, existing.academicYearId, input.name);
    if (clash && clash.id !== id) {
      throw new AppError("CONFLICT", "An exam with that name already exists in this academic year.", 409);
    }
  }

  const { examDate, ...fields } = input;
  const exam = await getPrisma().exam.update({
    where: { id },
    data: { ...fields, ...(examDate === undefined ? {} : { examDate }) },
  });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "EXAM_UPDATED",
    entityType: "EXAM",
    entityId: id,
    oldValue: { name: existing.name, status: existing.status },
    newValue: input,
    request,
  });
  return exam;
}

/* ---------------------------------- sheets -------------------------------- */

export async function listSheets(actor: Actor, examId: string, filter: ListSheets) {
  const exam = await repo.getExam(actor.schoolId, examId);
  if (!exam) missing("Exam");
  const viewer = await viewerFor(actor);
  const bands = await activeBands(actor.schoolId);

  const sheets = await repo.listSheets(actor.schoolId, examId, filter);
  // A teacher only ever receives the sheets they could mark themselves.
  if (viewer.roles.includes("ADMIN")) return sheets.map((sheet) => withGrades(sheet, bands));
  return sheets
    .filter((sheet) =>
      canEnterMarks(viewer, {
        academicYearId: exam.academicYearId,
        sectionId: sheet.sectionId,
        subjectId: sheet.subjectId,
      }),
    )
    .map((sheet) => withGrades(sheet, bands));
}

export async function addSheet(actor: Actor, examId: string, input: CreateSheet, request?: Request) {
  const exam = await repo.getExam(actor.schoolId, examId);
  if (!exam) missing("Exam");

  const [section, subject] = await Promise.all([
    repo.getSection(actor.schoolId, input.sectionId),
    repo.getSubject(actor.schoolId, input.subjectId),
  ]);
  if (!section) missing("Section");
  if (!subject) missing("Subject");

  const mapping = await repo.getClassSubject(actor.schoolId, exam.academicYearId, section.classId, input.subjectId);
  if (!mapping) {
    throw new AppError("VALIDATION_ERROR", "That subject is not taught in this class for the exam's academic year.", 400);
  }
  if (await repo.findSheetByKey(actor.schoolId, { examId, sectionId: input.sectionId, subjectId: input.subjectId })) {
    throw new AppError("CONFLICT", "A sheet for that section and subject already exists in this exam.", 409);
  }

  const sheet = await getPrisma().examSheet.create({
    data: { ...input, schoolId: actor.schoolId, examId },
    include: { section: true, subject: true, exam: true, marks: true },
  });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "EXAM_SHEET_CREATED",
    entityType: "EXAM_SHEET",
    entityId: sheet.id,
    newValue: { examId, sectionId: input.sectionId, subjectId: input.subjectId, maxMarks: input.maxMarks },
    request,
  });
  return withGrades(sheet, await activeBands(actor.schoolId));
}

/**
 * Marks entry: open only while the sheet is DRAFT, only for the section's own
 * roster, and only within the sheet's maximum. Replaces the submitted rows.
 */
export async function saveMarks(actor: Actor, sheetId: string, input: SaveMarks, request: Request) {
  const sheet = await repo.getSheet(actor.schoolId, sheetId);
  if (!sheet) missing("Marks sheet");
  const viewer = await viewerFor(actor);
  const placement = {
    academicYearId: sheet.exam.academicYearId,
    sectionId: sheet.sectionId,
    subjectId: sheet.subjectId,
  };
  if (!canEnterMarks(viewer, placement)) missing("Marks sheet");
  if (sheet.status !== "DRAFT") {
    throw new AppError(
      "CONFLICT",
      `Marks can only be changed while a sheet is DRAFT; this one is ${sheet.status}.`,
      409,
    );
  }

  const roster = await repo.findSectionRoster(actor.schoolId, sheet.sectionId, sheet.exam.academicYearId);
  const rosterIds = new Set(roster.map(({ id }) => id));
  const unknown = input.marks.filter(({ studentId }) => !rosterIds.has(studentId));
  if (unknown.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${unknown.length} student(s) are not enrolled in that section for the exam's academic year.`,
      400,
    );
  }
  const outOfRange = input.marks.find(
    ({ marksObtained }) => marksObtained !== null && (marksObtained < 0 || marksObtained > sheet.maxMarks),
  );
  if (outOfRange) {
    throw new AppError("VALIDATION_ERROR", `Marks must be between 0 and ${sheet.maxMarks}.`, 400);
  }

  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    for (const mark of input.marks) {
      await tx.examMark.upsert({
        where: { sheetId_studentId: { sheetId: sheet.id, studentId: mark.studentId } },
        create: {
          schoolId: actor.schoolId,
          sheetId: sheet.id,
          studentId: mark.studentId,
          marksObtained: mark.marksObtained,
          note: mark.note ?? null,
        },
        update: { marksObtained: mark.marksObtained, note: mark.note ?? null },
      });
    }
  });

  const saved = await repo.getSheet(actor.schoolId, sheetId);
  if (!saved) missing("Marks sheet");
  const result = withGrades(saved, await activeBands(actor.schoolId));
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "MARKS_SAVED",
    entityType: "EXAM_SHEET",
    entityId: sheet.id,
    newValue: result.summary,
    request,
  });
  return result;
}

export async function readSheet(actor: Actor, sheetId: string) {
  const sheet = await repo.getSheet(actor.schoolId, sheetId);
  if (!sheet) missing("Marks sheet");
  const viewer = await viewerFor(actor);
  if (
    !canEnterMarks(viewer, {
      academicYearId: sheet.exam.academicYearId,
      sectionId: sheet.sectionId,
      subjectId: sheet.subjectId,
    })
  ) {
    missing("Marks sheet");
  }
  const roster = await repo.findSectionRoster(actor.schoolId, sheet.sectionId, sheet.exam.academicYearId);
  const graded = withGrades(sheet, await activeBands(actor.schoolId));
  // Students without a mark yet still appear, so a sheet shows who is pending.
  const markedIds = new Set(graded.marks.map(({ studentId }: { studentId: string }) => studentId));
  return {
    ...graded,
    pending: roster
      .filter(({ id }) => !markedIds.has(id))
      .map(({ id, firstName, middleName, lastName, admissionNumber }) => ({
        id,
        admissionNumber,
        fullName: [firstName, middleName, lastName].filter(Boolean).join(" "),
      })),
  };
}

/**
 * DRAFT -> SUBMITTED (teacher or admin), SUBMITTED -> VERIFIED / back to
 * DRAFT, VERIFIED -> PUBLISHED: only the transitions the viewer is allowed,
 * each with a timestamp and an audit event.
 */
export async function transition(actor: Actor, sheetId: string, input: Transition, request: Request) {
  const sheet = await repo.getSheet(actor.schoolId, sheetId);
  if (!sheet) missing("Marks sheet");
  const viewer = await viewerFor(actor);
  const from = sheet.status as ExamStatusValue;
  if (from === input.status) {
    throw new AppError("VALIDATION_ERROR", `The sheet is already ${input.status}.`, 400);
  }
  if (
    !canTransition(viewer, from, input.status) ||
    // Submitting also requires the right to mark this sheet in the first place.
    (input.status === "SUBMITTED" &&
      !canEnterMarks(viewer, {
        academicYearId: sheet.exam.academicYearId,
        sectionId: sheet.sectionId,
        subjectId: sheet.subjectId,
      }))
  ) {
    throw new AppError(
      "FORBIDDEN",
      `You cannot move this sheet from ${from} to ${input.status}. Allowed: ${availableSheetTransitions(from).join(", ") || "none"}.`,
      403,
    );
  }

  const now = new Date();
  const updated = await getPrisma().examSheet.update({
    where: { id: sheet.id },
    data: {
      status: input.status,
      ...(input.status === "SUBMITTED" ? { submittedAt: now } : {}),
      ...(input.status === "VERIFIED" ? { verifiedAt: now } : {}),
      ...(input.status === "PUBLISHED" ? { publishedAt: now } : {}),
      ...(input.status === "DRAFT" ? { submittedAt: null, verifiedAt: null, publishedAt: null } : {}),
    },
    include: { section: true, subject: true, exam: true, marks: true },
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "EXAM_SHEET_STATUS_CHANGED",
    entityType: "EXAM_SHEET",
    entityId: sheet.id,
    oldValue: { status: from },
    newValue: { status: input.status, note: input.note },
    request,
  });
  return withGrades(updated, await activeBands(actor.schoolId));
}

/* ----------------------------- parent results ----------------------------- */

/**
 * A parent's published results, one entry per mark: only PUBLISHED sheets are
 * ever collected, and only for children linked through GuardianStudent.
 */
export async function listChildResults(actor: Actor) {
  const studentIds = await repo.findGuardianIds(actor.schoolId, { id: actor.id, email: actor.email });
  const [results, bands] = await Promise.all([
    repo.findPublishedResults(actor.schoolId, studentIds),
    activeBands(actor.schoolId),
  ]);

  const byStudent = new Map<string, Record<string, unknown>>();
  for (const result of results) {
    const obtained = result.marksObtained === null ? null : Number(result.marksObtained);
    const entry = byStudent.get(result.studentId) ?? {
      student: result.student,
      results: [],
    };
    (entry.results as unknown[]).push({
      examId: result.sheet.exam.id,
      examName: result.sheet.exam.name,
      examDate: result.sheet.exam.examDate,
      academicYear: result.sheet.exam.academicYear.name,
      subject: result.sheet.subject,
      marksObtained: obtained,
      maxMarks: result.sheet.maxMarks,
      passMarks: result.sheet.passMarks,
      result: gradeFor(obtained, result.sheet.maxMarks, result.sheet.passMarks, bands),
      publishedAt: result.sheet.publishedAt,
    });
    byStudent.set(result.studentId, entry);
  }
  return [...byStudent.values()];
}

/* ------------------------------ grade scale ------------------------------ */

/** The active scale (or null while the built-in default applies), for display and editing. */
export async function getGradeScale(actor: Actor) {
  const scale = await repo.findActiveGradeScale(actor.schoolId);
  if (!scale) return { scale: null };
  return {
    scale: {
      id: scale.id,
      name: scale.name,
      bands: scale.bands.map(({ label, minPercent, gpa }) => ({ label, minPercent, gpa })),
    },
  };
}

/** Replaces the school's grading scale wholesale; old bands are deleted with it. */
export async function replaceGradeScale(actor: Actor, input: UpsertScale, request: Request) {
  const bands = [...input.bands].sort((a, b) => b.minPercent - a.minPercent);
  const scale = await repo.replaceGradeScale(actor.schoolId, { name: input.name, bands });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "GRADE_SCALE_UPDATED",
    entityType: "GRADE_SCALE",
    entityId: scale.id,
    newValue: { name: scale.name, bands: bands.map(({ label, minPercent }) => ({ label, minPercent })) },
    request,
  });
  return getGradeScale(actor);
}

/** Drops the custom scale so the built-in default applies again. */
export async function resetGradeScale(actor: Actor, request: Request) {
  const removed = await repo.deleteGradeScale(actor.schoolId);
  if (!removed) {
    throw new AppError("NOT_FOUND", "No custom grade scale is configured.", 404);
  }
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "GRADE_SCALE_RESET",
    entityType: "GRADE_SCALE",
    entityId: actor.schoolId,
    request,
  });
  return getGradeScale(actor);
}
