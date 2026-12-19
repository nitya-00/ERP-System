import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import { findGuardianForUser } from "../guardians/guardians.repository.js";
import * as repo from "./attendance.repository.js";
import { canMarkAttendance, canViewSession, summarize, type AttendanceViewer } from "./attendance.scope.js";
import type { rosterQuerySchema, saveSessionSchema, sessionQuerySchema, updateSessionSchema } from "./attendance.schema.js";

type Actor = AuthenticatedUser;
type SaveSession = z.infer<typeof saveSessionSchema>;
type UpdateSession = z.infer<typeof updateSessionSchema>;
type SessionQuery = z.infer<typeof sessionQuerySchema>;
type RosterQuery = z.infer<typeof rosterQuerySchema>;

function missing(entity: string): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

async function viewerFor(actor: Actor): Promise<AttendanceViewer> {
  const teacherSectionIds = actor.roles.includes("TEACHER")
    ? await repo.findTeacherSectionIds(actor.schoolId, actor.id)
    : [];
  return { roles: actor.roles, teacherSectionIds };
}

function withSummary<T extends { records: Array<{ status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" }> }>(session: T) {
  return { ...session, summary: summarize(session.records) };
}

/** The register must describe the section it claims: placement, year, and date. */
async function assertRegisterContext(actor: Actor, input: { academicYearId: string; classId: string; sectionId: string; date: Date }) {
  const [academicYear, schoolClass, section] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, input.academicYearId),
    repo.getSchoolClass(actor.schoolId, input.classId),
    repo.getSection(actor.schoolId, input.sectionId),
  ]);
  if (!academicYear) missing("Academic year");
  if (!schoolClass) missing("Class");
  if (!section) missing("Section");
  if (section.classId !== input.classId) {
    throw new AppError("VALIDATION_ERROR", "That section does not belong to the selected class.", 400);
  }
  const day = Date.UTC(input.date.getUTCFullYear(), input.date.getUTCMonth(), input.date.getUTCDate());
  const start = academicYear.startDate.getTime();
  const end = academicYear.endDate.getTime();
  if (day < start || day > end) {
    throw new AppError("VALIDATION_ERROR", "That date falls outside the selected academic year.", 400);
  }
}

async function assertRosterMatches(actor: Actor, input: SaveSession, rosterIds: string[]) {
  const unknown = input.records.filter(({ studentId }) => !rosterIds.includes(studentId));
  if (unknown.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${unknown.length} student(s) are not enrolled in that section for this academic year.`,
      400,
    );
  }
  const duplicates = input.records.length - new Set(input.records.map(({ studentId }) => studentId)).size;
  if (duplicates > 0) {
    throw new AppError("VALIDATION_ERROR", "A student can only appear once in a register.", 400);
  }
}

/** Creates or replaces the register for one section and day, in one transaction. */
export async function saveSession(actor: Actor, input: SaveSession, request: Request) {
  const viewer = await viewerFor(actor);
  if (!canMarkAttendance(viewer, input.sectionId)) {
    throw new AppError("FORBIDDEN", "You are not assigned to that section.", 403);
  }
  await assertRegisterContext(actor, input);

  const roster = await repo.findSectionRoster(actor.schoolId, input.sectionId, input.academicYearId);
  await assertRosterMatches(actor, input, roster.map(({ id }) => id));

  const prisma = getPrisma();
  const sessionId = await prisma.$transaction(async (tx) => {
    const existing = await tx.attendanceSession.findFirst({
      where: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        classId: input.classId,
        sectionId: input.sectionId,
        date: input.date,
      },
    });

    const target = existing
      ? await tx.attendanceSession.update({ where: { id: existing.id }, data: { markedById: actor.id } })
      : await tx.attendanceSession.create({
          data: {
            schoolId: actor.schoolId,
            academicYearId: input.academicYearId,
            classId: input.classId,
            sectionId: input.sectionId,
            date: input.date,
            markedById: actor.id,
          },
        });

    await tx.attendanceRecord.deleteMany({ where: { sessionId: target.id } });
    await tx.attendanceRecord.createMany({
      data: input.records.map(({ studentId, status, note }) => ({
        schoolId: actor.schoolId,
        sessionId: target.id,
        studentId,
        status,
        note,
      })),
    });

    return target.id;
  });

  const session = await repo.getSession(actor.schoolId, sessionId);
  if (!session) missing("Attendance session");
  const result = withSummary(session);
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "ATTENDANCE_SAVED",
    entityType: "ATTENDANCE_SESSION",
    entityId: session.id,
    newValue: result.summary,
    request,
  });
  return result;
}

/** Replaces the rows of an existing register without moving its date or section. */
export async function updateSession(actor: Actor, id: string, input: UpdateSession, request: Request) {
  const session = await repo.getSession(actor.schoolId, id);
  if (!session) missing("Attendance session");
  return saveSession(
    actor,
    {
      academicYearId: session.academicYearId,
      classId: session.classId,
      sectionId: session.sectionId,
      date: session.date,
      records: input.records,
    },
    request,
  );
}

export async function readSession(actor: Actor, id: string) {
  const session = await repo.getSession(actor.schoolId, id);
  if (!session) missing("Attendance session");
  const viewer = await viewerFor(actor);
  if (!canViewSession(viewer, session.sectionId)) {
    missing("Attendance session");
  }
  return withSummary(session);
}

export async function list(actor: Actor, query: SessionQuery) {
  const viewer = await viewerFor(actor);
  if (!viewer.roles.includes("ADMIN") && !viewer.roles.includes("TEACHER")) {
    throw new AppError("FORBIDDEN", "You do not have permission to review attendance registers.", 403);
  }
  // A teacher only ever receives the sections they actually teach.
  const sectionIds = viewer.roles.includes("ADMIN") ? undefined : viewer.teacherSectionIds;
  if (query.sectionId && sectionIds && !sectionIds.includes(query.sectionId)) {
    throw new AppError("FORBIDDEN", "You are not assigned to that section.", 403);
  }

  const page = await repo.listSessions(actor.schoolId, { ...query, sectionIds });
  return { items: page.rows.map(withSummary), total: page.total, page: page.page, limit: page.limit };
}

/** The teacher's screen: who is in the section today, plus anything already marked. */
export async function roster(actor: Actor, query: RosterQuery) {
  const viewer = await viewerFor(actor);
  if (!canViewSession(viewer, query.sectionId)) {
    throw new AppError("FORBIDDEN", "You are not assigned to that section.", 403);
  }
  const section = await repo.getSection(actor.schoolId, query.sectionId);
  if (!section) missing("Section");

  const [students, session] = await Promise.all([
    repo.findSectionRoster(actor.schoolId, query.sectionId, query.academicYearId),
    query.date
      ? repo.findSessionByKey(actor.schoolId, {
          academicYearId: query.academicYearId,
          classId: section.classId,
          sectionId: query.sectionId,
          date: query.date,
        })
      : Promise.resolve(null),
  ]);

  return {
    students: students.map((student) => ({
      id: student.id,
      admissionNumber: student.admissionNumber,
      fullName: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" "),
      rollNumber: student.enrollments[0]?.rollNumber ?? null,
      status: session?.records.find((record) => record.studentId === student.id)?.status ?? null,
      note: session?.records.find((record) => record.studentId === student.id)?.note ?? null,
    })),
    session: session ? withSummary(session) : null,
  };
}

/**
 * A parent's view: one summary per linked child, calculated from that child's
 * own records, plus the most recent registers.
 */
export async function listChildrenAttendance(actor: Actor) {
  const guardian = await findGuardianForUser(actor.schoolId, { id: actor.id, email: actor.email });
  if (!guardian) return [];

  const studentIds = await repo.findLinkedStudentIds(actor.schoolId, [guardian.id]);
  if (studentIds.length === 0) return [];

  const [placements, ...recordsByStudent] = await Promise.all([
    repo.findStudentPlacements(studentIds, actor.schoolId),
    ...studentIds.map((studentId) => repo.findStudentAttendance(studentId, actor.schoolId, 60)),
  ]);

  return studentIds.map((studentId, index) => {
    const placement = placements.find(({ id }) => id === studentId);
    const records = recordsByStudent[index] ?? [];
    const recent = records.slice(0, 10).map((record) => ({
      date: record.session.date,
      status: record.status,
      note: record.note,
      sectionId: record.session.sectionId,
    }));
    return {
      studentId,
      admissionNumber: placement?.admissionNumber ?? null,
      fullName: placement ? [placement.firstName, placement.middleName, placement.lastName].filter(Boolean).join(" ") : null,
      enrollment: placement?.enrollments[0] ?? null,
      summary: summarize(records),
      recent,
    };
  });
}
