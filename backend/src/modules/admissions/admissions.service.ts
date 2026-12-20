import { Prisma } from "@prisma/client";
import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import { availableTransitions, canTransition, isDecided, type AdmissionStatus } from "./admissions.lifecycle.js";
import * as repo from "./admissions.repository.js";
import type {
  createApplicationSchema,
  enrolSchema,
  listApplicationsQuerySchema,
  transitionSchema,
  updateApplicationSchema,
} from "./admissions.schema.js";

type Actor = AuthenticatedUser;
type CreateApplication = z.infer<typeof createApplicationSchema>;
type UpdateApplication = z.infer<typeof updateApplicationSchema>;
type Transition = z.infer<typeof transitionSchema>;
type Enrol = z.infer<typeof enrolSchema>;
type ListQuery = z.infer<typeof listApplicationsQuerySchema>;

function missing(): never {
  throw new AppError("NOT_FOUND", "That application was not found in your school.", 404);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** ADM-2026-0001 style numbers, unique per school, retried if two open at once. */
async function nextApplicationNumber(schoolId: string, offset = 0): Promise<string> {
  const count = await repo.countApplications(schoolId);
  return `ADM-${new Date().getFullYear()}-${String(count + 1 + offset).padStart(4, "0")}`;
}

export async function list(actor: Actor, query: ListQuery) {
  const page = await repo.listApplications(actor.schoolId, query);
  return { items: page.rows, total: page.total, page: page.page, limit: page.limit };
}

export async function read(actor: Actor, id: string) {
  const application = await repo.getApplication(actor.schoolId, id);
  if (!application) missing();
  return { ...application, availableTransitions: availableTransitions(application.status as AdmissionStatus) };
}

export async function create(actor: Actor, input: CreateApplication, request: Request) {
  const [academicYear, schoolClass] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, input.academicYearId),
    repo.getSchoolClass(actor.schoolId, input.appliedClassId),
  ]);
  if (!academicYear) throw new AppError("NOT_FOUND", "Academic year was not found in your school.", 404);
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; applications cannot be opened for it.", 400);
  }
  if (!schoolClass) throw new AppError("NOT_FOUND", "Class was not found in your school.", 404);

  const { guardian, ...fields } = input;
  const applicationNumber = await nextApplicationNumber(actor.schoolId);

  let application;
  try {
    application = await getPrisma().admissionApplication.create({
      data: {
        ...fields,
        schoolId: actor.schoolId,
        applicationNumber,
        status: input.status ?? "APPLICATION",
        guardianFirstName: guardian.firstName,
        guardianLastName: guardian.lastName,
        guardianPhone: guardian.phone,
        guardianEmail: guardian.email,
        guardianRelationship: guardian.relationship,
      },
      include: { academicYear: true, appliedClass: true },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Two applications opened at the same moment: retry with the next number.
    application = await getPrisma().admissionApplication.create({
      data: {
        ...fields,
        schoolId: actor.schoolId,
        applicationNumber: await nextApplicationNumber(actor.schoolId, 1),
        status: input.status ?? "APPLICATION",
        guardianFirstName: guardian.firstName,
        guardianLastName: guardian.lastName,
        guardianPhone: guardian.phone,
        guardianEmail: guardian.email,
        guardianRelationship: guardian.relationship,
      },
      include: { academicYear: true, appliedClass: true },
    });
  }

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "ADMISSION_CREATED",
    entityType: "ADMISSION_APPLICATION",
    entityId: application.id,
    newValue: { applicationNumber, status: application.status, className: application.appliedClass.name },
    request,
  });
  return application;
}

export async function update(actor: Actor, id: string, input: UpdateApplication, request: Request) {
  const existing = await repo.getApplication(actor.schoolId, id);
  if (!existing) missing();
  if (isDecided(existing.status as AdmissionStatus)) {
    throw new AppError("VALIDATION_ERROR", "A decided application cannot be edited.", 400);
  }
  if (input.academicYearId || input.appliedClassId) {
    const [academicYear, schoolClass] = await Promise.all([
      repo.getAcademicYear(actor.schoolId, input.academicYearId ?? existing.academicYearId),
      repo.getSchoolClass(actor.schoolId, input.appliedClassId ?? existing.appliedClassId),
    ]);
    if (!academicYear) throw new AppError("NOT_FOUND", "Academic year was not found in your school.", 404);
    if (academicYear.status === "CLOSED") {
      throw new AppError("VALIDATION_ERROR", "That academic year is closed; applications cannot be moved into it.", 400);
    }
    if (!schoolClass) throw new AppError("NOT_FOUND", "Class was not found in your school.", 404);
  }

  const { guardian, ...fields } = input;
  const application = await getPrisma().admissionApplication.update({
    where: { id },
    data: {
      ...fields,
      ...(guardian
        ? {
            guardianFirstName: guardian.firstName,
            guardianLastName: guardian.lastName,
            guardianPhone: guardian.phone,
            guardianEmail: guardian.email,
            guardianRelationship: guardian.relationship,
          }
        : {}),
    },
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "ADMISSION_UPDATED",
    entityType: "ADMISSION_APPLICATION",
    entityId: id,
    oldValue: { status: existing.status, appliedClassId: existing.appliedClassId },
    newValue: input,
    request,
  });
  return application;
}

/** Moves the application along the lifecycle, refusing steps that skip or reverse it. */
export async function transition(actor: Actor, id: string, input: Transition, request: Request) {
  const existing = await repo.getApplication(actor.schoolId, id);
  if (!existing) missing();

  const from = existing.status as AdmissionStatus;
  if (from === input.status) {
    throw new AppError("VALIDATION_ERROR", `The application is already ${input.status}.`, 400);
  }
  if (!canTransition(from, input.status)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `An application cannot move from ${from} to ${input.status}. Allowed next: ${availableTransitions(from).join(", ") || "none (enrol it)"}.`,
      400,
    );
  }

  const decided = input.status === "APPROVED" || input.status === "REJECTED";
  const application = await getPrisma().admissionApplication.update({
    where: { id },
    data: {
      status: input.status,
      ...(decided ? { decidedAt: new Date() } : {}),
      ...(input.note ? { notes: input.note } : {}),
    },
    include: { academicYear: true, appliedClass: true },
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "ADMISSION_STATUS_CHANGED",
    entityType: "ADMISSION_APPLICATION",
    entityId: id,
    oldValue: { status: from },
    newValue: { status: input.status, note: input.note },
    request,
  });
  return { ...application, availableTransitions: availableTransitions(input.status) };
}

/**
 * Approval is only a decision; enrolment is what creates the student. Student,
 * guardian, links, placement, and the application's own status all commit
 * together or not at all.
 */
export async function enrol(actor: Actor, id: string, input: Enrol, request: Request) {
  const application = await repo.getApplication(actor.schoolId, id);
  if (!application) missing();
  if (application.status !== "APPROVED") {
    throw new AppError("VALIDATION_ERROR", "Only an approved application can be enrolled.", 400);
  }
  if (application.studentId) {
    throw new AppError("CONFLICT", "This application has already been enrolled.", 409);
  }

  const [academicYear, schoolClass, section] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, application.academicYearId),
    repo.getSchoolClass(actor.schoolId, application.appliedClassId),
    repo.getSection(actor.schoolId, input.sectionId),
  ]);
  if (!academicYear) throw new AppError("NOT_FOUND", "Academic year was not found in your school.", 404);
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; students cannot be placed in it.", 400);
  }
  if (!schoolClass) throw new AppError("NOT_FOUND", "Class was not found in your school.", 404);
  if (!section) throw new AppError("NOT_FOUND", "Section was not found in your school.", 404);
  if (section.classId !== application.appliedClassId) {
    throw new AppError("VALIDATION_ERROR", "That section does not belong to the class applied for.", 400);
  }

  const prisma = getPrisma();
  const studentId = await prisma.$transaction(async (tx) => {
    const student = await tx.student.create({
      data: {
        schoolId: actor.schoolId,
        admissionNumber: application.applicationNumber,
        firstName: application.firstName,
        middleName: application.middleName,
        lastName: application.lastName,
        gender: application.gender,
        dateOfBirth: application.dateOfBirth,
        admissionDate: new Date(),
        status: "ACTIVE",
      },
    });

    const existingGuardian = await tx.guardian.findFirst({
      where: {
        schoolId: actor.schoolId,
        phone: application.guardianPhone,
        firstName: application.guardianFirstName,
        lastName: application.guardianLastName,
      },
      select: { id: true },
    });
    const guardian = existingGuardian
      ?? (await tx.guardian.create({
          data: {
            schoolId: actor.schoolId,
            firstName: application.guardianFirstName,
            lastName: application.guardianLastName,
            phone: application.guardianPhone,
            email: application.guardianEmail,
          },
        }));

    await tx.guardianStudent.create({
      data: {
        schoolId: actor.schoolId,
        guardianId: guardian.id,
        studentId: student.id,
        relationship: application.guardianRelationship,
        isPrimary: true,
        canReceiveNotifications: true,
      },
    });

    for (const entry of input.guardians ?? []) {
      const extra =
        (await tx.guardian.findFirst({
          where: { schoolId: actor.schoolId, phone: entry.phone, firstName: entry.firstName, lastName: entry.lastName },
          select: { id: true },
        }))
        ?? (await tx.guardian.create({
            data: {
              schoolId: actor.schoolId,
              firstName: entry.firstName,
              lastName: entry.lastName,
              phone: entry.phone,
              email: entry.email,
              occupation: entry.occupation,
            },
          }));
      if (extra.id === guardian.id) continue;
      await tx.guardianStudent.create({
        data: {
          schoolId: actor.schoolId,
          guardianId: extra.id,
          studentId: student.id,
          relationship: entry.relationship,
          isPrimary: entry.isPrimary ?? false,
          canReceiveNotifications: entry.canReceiveNotifications ?? true,
        },
      });
    }

    await tx.enrollment.create({
      data: {
        schoolId: actor.schoolId,
        studentId: student.id,
        academicYearId: application.academicYearId,
        classId: application.appliedClassId,
        sectionId: input.sectionId,
        rollNumber: input.rollNumber ?? null,
        status: "ACTIVE",
      },
    });

    await tx.admissionApplication.update({
      where: { id: application.id },
      data: { status: "ENROLLED", studentId: student.id, decidedAt: application.decidedAt ?? new Date() },
    });

    return student.id;
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "ADMISSION_ENROLLED",
    entityType: "ADMISSION_APPLICATION",
    entityId: application.id,
    newValue: {
      studentId,
      admissionNumber: application.applicationNumber,
      sectionId: input.sectionId,
      guardians: (input.guardians?.length ?? 0) + 1,
    },
    request,
  });

  return read(actor, application.id);
}
