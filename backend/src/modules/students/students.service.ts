import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as guardians from "../guardians/guardians.service.js";
import { findGuardianLink, getGuardian } from "../guardians/guardians.repository.js";
import type { linkGuardianSchema } from "../guardians/guardians.schema.js";
import * as repo from "./students.repository.js";
import { canViewStudent, fullName, studentDTO, type EnrichedStudent, type StudentViewer } from "./students.scope.js";
import type {
  createEnrollmentSchema,
  createStudentSchema,
  listStudentsQuerySchema,
  promoteSchema,
  updateStudentSchema,
} from "./students.schema.js";

type Actor = AuthenticatedUser;
type CreateStudent = z.infer<typeof createStudentSchema>;
type UpdateStudent = z.infer<typeof updateStudentSchema>;
type ListQuery = z.infer<typeof listStudentsQuerySchema>;
type CreateEnrollment = z.infer<typeof createEnrollmentSchema>;
type Promote = z.infer<typeof promoteSchema>;
type LinkGuardian = z.infer<typeof linkGuardianSchema>;

function missing(entity = "Student"): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

async function audit(actor: Actor, request: Request, action: string, entityType: string, entityId: string, changes?: { oldValue?: unknown; newValue?: unknown }) {
  await recordAuditEvent({ schoolId: actor.schoolId, actorId: actor.id, action, entityType, entityId, ...changes, request });
}

/**
 * Resolves only what the viewer is entitled to reach: the sections a teacher
 * teaches, and the students a guardian is linked to. Nothing else is collected.
 */
async function viewerFor(actor: Actor): Promise<StudentViewer> {
  const teacherSectionIds = actor.roles.includes("TEACHER")
    ? await repo.findTeacherSectionIds(actor.schoolId, actor.id)
    : [];
  const linkedStudentIds = actor.roles.includes("PARENT")
    ? await repo.findLinkedStudentIds(actor.schoolId, { id: actor.id, email: actor.email })
    : [];
  return { roles: actor.roles, teacherSectionIds, linkedStudentIds };
}

type LoadedStudent = Awaited<ReturnType<typeof repo.getStudent>>;

function enrich(student: NonNullable<LoadedStudent>): EnrichedStudent {
  return {
    ...student,
    currentEnrollment: student.enrollments.find(({ status }) => status === "ACTIVE") ?? null,
  };
}

export async function list(actor: Actor, query: ListQuery) {
  const page = await repo.listStudents(actor.schoolId, query);
  const viewer: StudentViewer = { roles: actor.roles, teacherSectionIds: [], linkedStudentIds: [] };
  return {
    items: page.rows.map((row) => studentDTO(enrich(row), viewer)),
    total: page.total,
    page: page.page,
    limit: page.limit,
  };
}

/**
 * The single read path for every role. Someone who may not see the student gets
 * the same 404 as a missing record, so ids cannot be probed.
 */
export async function read(actor: Actor, id: string) {
  const student = await repo.getStudent(actor.schoolId, id);
  if (!student) missing();
  const viewer = await viewerFor(actor);
  const enriched = enrich(student);
  if (!canViewStudent(viewer, { id: enriched.id, currentSectionId: enriched.currentEnrollment?.sectionId ?? null })) {
    missing();
  }
  return studentDTO(enriched, viewer);
}

async function assertPlacement(
  schoolId: string,
  placement: { academicYearId: string; classId: string; sectionId: string },
) {
  const [academicYear, schoolClass, section] = await Promise.all([
    repo.getAcademicYear(schoolId, placement.academicYearId),
    repo.getSchoolClass(schoolId, placement.classId),
    repo.getSection(schoolId, placement.sectionId),
  ]);
  if (!academicYear) missing("Academic year");
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; students cannot be placed in it.", 400);
  }
  if (!schoolClass) missing("Class");
  if (!section) missing("Section");
  if (section.classId !== placement.classId) {
    throw new AppError("VALIDATION_ERROR", "That section does not belong to the selected class.", 400);
  }
}

export async function create(actor: Actor, input: CreateStudent, request: Request) {
  if (await repo.findStudentByAdmissionNumber(actor.schoolId, input.admissionNumber)) {
    throw new AppError("CONFLICT", "A student with that admission number already exists.", 409);
  }
  if (input.enrollment) await assertPlacement(actor.schoolId, input.enrollment);

  const { enrollment, guardians: guardianEntries, ...fields } = input;
  const prisma = getPrisma();
  const student = await prisma.$transaction(async (tx) => {
    const created = await tx.student.create({ data: { ...fields, schoolId: actor.schoolId } });
    if (enrollment) {
      await tx.enrollment.create({
        data: { ...enrollment, schoolId: actor.schoolId, studentId: created.id, status: "ACTIVE" },
      });
    }
    if (guardianEntries?.length) {
      let primaryAssigned = false;
      for (const entry of guardianEntries) {
        const guardian = await tx.guardian.create({
          data: {
            firstName: entry.firstName,
            lastName: entry.lastName,
            phone: entry.phone,
            email: entry.email,
            occupation: entry.occupation,
            schoolId: actor.schoolId,
          },
        });
        const isPrimary = entry.isPrimary ?? !primaryAssigned;
        if (isPrimary) primaryAssigned = true;
        await tx.guardianStudent.create({
          data: {
            schoolId: actor.schoolId,
            guardianId: guardian.id,
            studentId: created.id,
            relationship: entry.relationship,
            isPrimary,
            canReceiveNotifications: entry.canReceiveNotifications ?? true,
          },
        });
      }
    }
    return created;
  });

  await audit(actor, request, "STUDENT_CREATED", "STUDENT", student.id, {
    newValue: { admissionNumber: student.admissionNumber, name: fullName(student) },
  });
  return read(actor, student.id);
}

export async function update(actor: Actor, id: string, input: UpdateStudent, request: Request) {
  const existing = await repo.getStudent(actor.schoolId, id);
  if (!existing) missing();
  if (input.admissionNumber && input.admissionNumber !== existing.admissionNumber) {
    const clash = await repo.findStudentByAdmissionNumber(actor.schoolId, input.admissionNumber);
    if (clash && clash.id !== id) {
      throw new AppError("CONFLICT", "A student with that admission number already exists.", 409);
    }
  }
  const student = await getPrisma().student.update({ where: { id }, data: input });
  await audit(actor, request, "STUDENT_UPDATED", "STUDENT", id, {
    oldValue: { admissionNumber: existing.admissionNumber, status: existing.status, phone: existing.phone },
    newValue: input,
  });
  return student;
}

/**
 * Placement changes. A new year promotes the old placement (history is kept);
 * a change inside the same year rewrites that year's row, because a student can
 * only ever hold one enrolment per academic year.
 */
export async function addEnrollment(actor: Actor, studentId: string, input: CreateEnrollment, request: Request) {
  const student = await repo.getStudent(actor.schoolId, studentId);
  if (!student) missing();
  await assertPlacement(actor.schoolId, input);

  const prisma = getPrisma();
  const enrollment = await prisma.$transaction(async (tx) => {
    const existingSameYear = await tx.enrollment.findFirst({
      where: { schoolId: actor.schoolId, studentId, academicYearId: input.academicYearId },
    });
    if (existingSameYear) {
      const updated = await tx.enrollment.update({
        where: { id: existingSameYear.id },
        data: { classId: input.classId, sectionId: input.sectionId, rollNumber: input.rollNumber ?? null, status: "ACTIVE" },
      });
      await recordAuditEvent({
        schoolId: actor.schoolId,
        actorId: actor.id,
        action: "ENROLLMENT_PLACEMENT_CHANGED",
        entityType: "ENROLLMENT",
        entityId: updated.id,
        oldValue: { classId: existingSameYear.classId, sectionId: existingSameYear.sectionId, rollNumber: existingSameYear.rollNumber },
        newValue: { classId: updated.classId, sectionId: updated.sectionId, rollNumber: updated.rollNumber },
        request,
      });
      return updated;
    }

    await tx.enrollment.updateMany({
      where: { schoolId: actor.schoolId, studentId, status: "ACTIVE" },
      data: { status: "PROMOTED" },
    });
    const created = await tx.enrollment.create({
      data: { ...input, schoolId: actor.schoolId, studentId, status: "ACTIVE" },
    });
    await recordAuditEvent({
      schoolId: actor.schoolId,
      actorId: actor.id,
      action: "ENROLLMENT_CREATED",
      entityType: "ENROLLMENT",
      entityId: created.id,
      newValue: { academicYearId: created.academicYearId, classId: created.classId, sectionId: created.sectionId },
      request,
    });
    return created;
  });

  return enrollment;
}

/**
 * Bulk year-end promotion. Every active enrolment in the source placement gets
 * a NEW enrolment in the target year — the old row is marked PROMOTED and kept,
 * so placement history is never rewritten. Students who already hold a
 * target-year enrolment are skipped (the run is therefore safe to repeat), and
 * a roll number that would collide in the target section is dropped rather
 * than failing the whole batch.
 */
export async function promote(actor: Actor, input: Promote, request: Request) {
  const [fromYear, toYear, fromClass, toClass] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, input.fromAcademicYearId),
    repo.getAcademicYear(actor.schoolId, input.toAcademicYearId),
    repo.getSchoolClass(actor.schoolId, input.classId),
    repo.getSchoolClass(actor.schoolId, input.toClassId),
  ]);
  if (!fromYear) missing("Academic year");
  if (!toYear) missing("Target academic year");
  if (toYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; students cannot be placed in it.", 400);
  }
  if (!fromClass) missing("Class");
  if (!toClass) missing("Target class");

  /* pair each source section with its target section */
  const pairs = new Map<string, string>();
  if (input.sectionId) {
    const source = await repo.getSection(actor.schoolId, input.sectionId);
    if (!source) missing("Section");
    if (source.classId !== input.classId) {
      throw new AppError("VALIDATION_ERROR", "That section does not belong to the selected class.", 400);
    }
    const target = input.toSectionId ? await repo.getSection(actor.schoolId, input.toSectionId) : null;
    if (!target) missing("Target section");
    if (target.classId !== input.toClassId) {
      throw new AppError("VALIDATION_ERROR", "That target section does not belong to the target class.", 400);
    }
    pairs.set(source.id, target.id);
  } else {
    const [sourceSections, targetSections] = await Promise.all([
      repo.listClassSections(actor.schoolId, input.classId),
      repo.listClassSections(actor.schoolId, input.toClassId),
    ]);
    if (sourceSections.length === 0) {
      throw new AppError("VALIDATION_ERROR", "The source class has no active sections.", 400);
    }
    for (const section of sourceSections) {
      const match = targetSections.find((candidate) => candidate.name === section.name);
      if (!match) {
        throw new AppError(
          "VALIDATION_ERROR",
          `${toClass.name} has no section named "${section.name}" to promote ${fromClass.name} ${section.name} into.`,
          400,
        );
      }
      pairs.set(section.id, match.id);
    }
  }

  const prisma = getPrisma();
  const sourceEnrollments = await prisma.enrollment.findMany({
    where: {
      schoolId: actor.schoolId,
      academicYearId: input.fromAcademicYearId,
      classId: input.classId,
      sectionId: { in: [...pairs.keys()] },
      status: "ACTIVE",
    },
    orderBy: [{ sectionId: "asc" }, { rollNumber: "asc" }],
    select: { id: true, studentId: true, sectionId: true, rollNumber: true },
  });
  if (sourceEnrollments.length === 0) {
    throw new AppError("VALIDATION_ERROR", "No active students were found in that class for the source year.", 400);
  }

  const studentIds = sourceEnrollments.map(({ studentId }) => studentId);
  const targetSectionIds = [...new Set(pairs.values())];
  // Rolls already sitting in the target sections (the unique index is status-blind).
  const [occupied, existing] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        schoolId: actor.schoolId,
        academicYearId: input.toAcademicYearId,
        sectionId: { in: targetSectionIds },
        rollNumber: { not: null },
      },
      select: { sectionId: true, rollNumber: true },
    }),
    prisma.enrollment.findMany({
      where: { schoolId: actor.schoolId, academicYearId: input.toAcademicYearId, studentId: { in: studentIds } },
      select: { studentId: true },
    }),
  ]);
  const taken = new Set(occupied.map(({ sectionId, rollNumber }) => `${sectionId}|${rollNumber}`));
  const alreadyPlaced = new Set(existing.map(({ studentId }) => studentId));

  let promoted = 0;
  let skipped = 0;
  let rollAdjusted = 0;
  const promotedStudentIds: string[] = [];

  await prisma.$transaction(async (tx) => {
    for (const enrollment of sourceEnrollments) {
      if (alreadyPlaced.has(enrollment.studentId)) {
        skipped += 1;
        continue;
      }
      const toSectionId = pairs.get(enrollment.sectionId);
      if (!toSectionId) continue;
      let rollNumber = enrollment.rollNumber;
      if (rollNumber && taken.has(`${toSectionId}|${rollNumber}`)) {
        rollNumber = null;
        rollAdjusted += 1;
      }
      if (rollNumber) taken.add(`${toSectionId}|${rollNumber}`);
      await tx.enrollment.create({
        data: {
          schoolId: actor.schoolId,
          studentId: enrollment.studentId,
          academicYearId: input.toAcademicYearId,
          classId: input.toClassId,
          sectionId: toSectionId,
          rollNumber,
          status: "ACTIVE",
        },
      });
      await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: "PROMOTED" } });
      promoted += 1;
      promotedStudentIds.push(enrollment.studentId);
    }
  });

  await audit(actor, request, "STUDENTS_PROMOTED", "ENROLLMENT", input.toClassId, {
    newValue: {
      fromAcademicYearId: input.fromAcademicYearId,
      toAcademicYearId: input.toAcademicYearId,
      fromClassId: input.classId,
      toClassId: input.toClassId,
      promoted,
      skipped,
      rollAdjusted,
      studentIds: promotedStudentIds,
    },
  });
  return { promoted, skipped, rollAdjusted };
}

/** Links a guardian to a student — the only thing that ever grants a parent access. */
export async function linkGuardian(actor: Actor, studentId: string, input: LinkGuardian, request: Request) {
  const student = await repo.getStudent(actor.schoolId, studentId);
  if (!student) missing();

  let guardianId = input.guardianId;
  if (guardianId) {
    const existing = await getGuardian(actor.schoolId, guardianId);
    if (!existing) missing("Guardian");
  } else {
    if (!input.firstName || !input.lastName || !input.phone) {
      throw new AppError("VALIDATION_ERROR", "A guardian's first name, last name and phone are required.", 400);
    }
    const created = await guardians.create(
      actor,
      { firstName: input.firstName, lastName: input.lastName, phone: input.phone, email: input.email, occupation: input.occupation },
      request,
    );
    guardianId = created.id;
  }

  if (await findGuardianLink(actor.schoolId, guardianId, studentId)) {
    throw new AppError("CONFLICT", "That guardian is already linked to this student.", 409);
  }

  const prisma = getPrisma();
  if (input.isPrimary) {
    await prisma.guardianStudent.updateMany({
      where: { schoolId: actor.schoolId, studentId, isPrimary: true },
      data: { isPrimary: false },
    });
  }

  const link = await prisma.guardianStudent.create({
    data: {
      schoolId: actor.schoolId,
      guardianId,
      studentId,
      relationship: input.relationship,
      isPrimary: input.isPrimary ?? false,
      canReceiveNotifications: input.canReceiveNotifications ?? true,
    },
  });
  await audit(actor, request, "GUARDIAN_LINKED", "GUARDIAN_STUDENT", link.id, {
    newValue: { guardianId, studentId, relationship: input.relationship },
  });
  return link;
}

export async function unlinkGuardian(actor: Actor, studentId: string, guardianId: string, request: Request) {
  const link = await findGuardianLink(actor.schoolId, guardianId, studentId);
  if (!link) missing("Guardian link");
  await getPrisma().guardianStudent.delete({ where: { id: link.id } });
  await audit(actor, request, "GUARDIAN_UNLINKED", "GUARDIAN_STUDENT", link.id, {
    oldValue: { guardianId, studentId, relationship: link.relationship },
  });
  return { unlinked: true };
}

/** A parent's own children, resolved only through their GuardianStudent links. */
export async function listChildren(actor: Actor) {
  const guardian = await getPrisma().guardian.findFirst({
    where: { schoolId: actor.schoolId, OR: [{ userId: actor.id }, { email: actor.email }] },
    select: { id: true },
  });
  if (!guardian) return [];

  const links = await getPrisma().guardianStudent.findMany({
    where: { schoolId: actor.schoolId, guardianId: guardian.id },
    select: { studentId: true, isPrimary: true, relationship: true },
  });
  if (links.length === 0) return [];

  const students = await getPrisma().student.findMany({
    where: { schoolId: actor.schoolId, id: { in: links.map(({ studentId }) => studentId) } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: { enrollments: { orderBy: { createdAt: "desc" }, include: { academicYear: { select: { id: true, name: true, status: true } }, class: { select: { id: true, name: true } }, section: { select: { id: true, name: true } } } }, guardians: { include: { guardian: true } } },
  });

  const viewer: StudentViewer = { roles: ["PARENT"], teacherSectionIds: [], linkedStudentIds: students.map(({ id }) => id) };
  return students.map((student) => ({
    ...studentDTO(enrich(student), viewer),
    relationship: links.find(({ studentId }) => studentId === student.id)?.relationship ?? null,
    isPrimary: links.find(({ studentId }) => studentId === student.id)?.isPrimary ?? false,
  }));
}
