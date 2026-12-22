import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import { provisionErpUser } from "../users/users.provisioning.js";
import * as repo from "./teachers.repository.js";
import type {
  createAssignmentSchema,
  createTeacherSchema,
  listTeachersQuerySchema,
  teacherLoginSchema,
  updateAssignmentSchema,
  updateTeacherSchema,
} from "./teachers.schema.js";

type Actor = { id: string; schoolId: string };
type CreateTeacher = z.infer<typeof createTeacherSchema>;
type UpdateTeacher = z.infer<typeof updateTeacherSchema>;
type ListQuery = z.infer<typeof listTeachersQuerySchema>;
type CreateAssignment = z.infer<typeof createAssignmentSchema>;
type UpdateAssignment = z.infer<typeof updateAssignmentSchema>;
type TeacherLogin = z.infer<typeof teacherLoginSchema>;

type AssignableKeys = Pick<CreateAssignment, "academicYearId" | "classId" | "sectionId" | "subjectId">;

function missing(entity: string): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

async function audit(actor: Actor, request: Request, action: string, entityType: string, entityId: string) {
  await recordAuditEvent({ schoolId: actor.schoolId, actorId: actor.id, action, entityType, entityId, request });
}

export async function listTeachers(actor: Actor, query: ListQuery) {
  return repo.listTeachers(actor.schoolId, query);
}

export async function readTeacher(actor: Actor, id: string) {
  const teacher = await repo.getTeacher(actor.schoolId, id);
  if (!teacher) missing("Teacher");
  return teacher;
}

/**
 * The teacher record linked to the signed-in account, with its active
 * assignments. A user without a staff record gets 404 — admins and parents
 * have no business calling this.
 */
export async function readMyTeacher(actor: Actor) {
  const teacher = await repo.getTeacherByUserId(actor.schoolId, actor.id);
  if (!teacher) missing("Teacher");
  return teacher;
}

export async function createTeacher(actor: Actor, input: CreateTeacher, request: Request) {
  if (await repo.findTeacherByEmployeeNumber(actor.schoolId, input.employeeNumber)) {
    throw new AppError("CONFLICT", "A teacher with that employee number already exists.", 409);
  }
  const teacher = await getPrisma().teacher.create({ data: { ...input, schoolId: actor.schoolId } });
  await audit(actor, request, "TEACHER_CREATED", "TEACHER", teacher.id);
  return teacher;
}

export async function updateTeacher(actor: Actor, id: string, input: UpdateTeacher, request: Request) {
  if (!await repo.getTeacher(actor.schoolId, id)) missing("Teacher");
  if (input.employeeNumber) {
    const clash = await repo.findTeacherByEmployeeNumber(actor.schoolId, input.employeeNumber);
    if (clash && clash.id !== id) {
      throw new AppError("CONFLICT", "A teacher with that employee number already exists.", 409);
    }
  }
  const teacher = await getPrisma().teacher.update({ where: { id }, data: input });
  await audit(actor, request, "TEACHER_UPDATED", "TEACHER", id);
  return teacher;
}

/**
 * Grants a teacher their portal login: Supabase Auth account, ERP user with the
 * TEACHER role, and the Teacher.userId link. Re-running for the same address
 * returns the existing login instead of creating a second one.
 */
export async function provisionTeacherLogin(actor: Actor, id: string, input: TeacherLogin, request: Request) {
  const teacher = await readTeacher(actor, id);
  const email = input.email ?? teacher.email;
  if (!email) {
    throw new AppError("VALIDATION_ERROR", "The teacher needs an email address before a login can be created.", 400);
  }

  const linked = teacher.userId
    ? await getPrisma().user.findFirst({ where: { id: teacher.userId, schoolId: actor.schoolId } })
    : undefined;

  if (linked) {
    if (linked.email !== email) {
      throw new AppError("CONFLICT", "This teacher's login already exists with a different email address.", 409);
    }
    return { email, userId: linked.id, password: null as string | null, alreadyProvisioned: true };
  }

  const { user, password } = await provisionErpUser({
    schoolId: actor.schoolId,
    email,
    role: "TEACHER",
    displayName: `${teacher.firstName} ${teacher.lastName}`,
    password: input.password,
  });

  await getPrisma().teacher.update({ where: { id: teacher.id }, data: { userId: user.id } });
  await audit(actor, request, "TEACHER_LOGIN_PROVISIONED", "TEACHER", teacher.id);

  return {
    email,
    userId: user.id,
    password: input.password ? null : password,
    alreadyProvisioned: false,
  };
}

/**
 * Every assignment must point at an existing, open academic year, a class, a
 * section of that class, a subject, and a subject actually taught in that class.
 */
async function assertAssignable(actor: Actor, teacherId: string, keys: AssignableKeys, excludeAssignmentId?: string) {
  const [academicYear, schoolClass, section, subject, mapping] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, keys.academicYearId),
    repo.getSchoolClass(actor.schoolId, keys.classId),
    repo.getSection(actor.schoolId, keys.sectionId),
    repo.getSubject(actor.schoolId, keys.subjectId),
    repo.getClassSubject(actor.schoolId, keys.academicYearId, keys.classId, keys.subjectId),
  ]);

  if (!academicYear) missing("Academic year");
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; assignments cannot be changed.", 400);
  }
  if (!schoolClass) missing("Class");
  if (!section) missing("Section");
  if (section.classId !== keys.classId) {
    throw new AppError("VALIDATION_ERROR", "That section does not belong to the selected class.", 400);
  }
  if (!subject) missing("Subject");
  if (!mapping) {
    throw new AppError("VALIDATION_ERROR", "That subject is not taught in this class for the selected academic year.", 400);
  }

  const duplicate = await repo.findDuplicateAssignment(actor.schoolId, { teacherId, ...keys });
  if (duplicate && duplicate.id !== excludeAssignmentId) {
    throw new AppError("CONFLICT", "That assignment already exists.", 409);
  }
}

/** Only one teacher may be the active class teacher of a section in an academic year. */
async function demoteOtherClassTeachers(actor: Actor, keys: AssignableKeys, keepAssignmentId: string | undefined, request: Request) {
  const others = await repo.findOtherClassTeacher(actor.schoolId, keys.academicYearId, keys.sectionId, keepAssignmentId);
  for (const other of others) {
    await getPrisma().teacherAssignment.update({ where: { id: other.id }, data: { isClassTeacher: false } });
    await recordAuditEvent({
      schoolId: actor.schoolId,
      actorId: actor.id,
      action: "TEACHER_CLASS_TEACHER_REPLACED",
      entityType: "TEACHER_ASSIGNMENT",
      entityId: other.id,
      newValue: { replacedBy: keepAssignmentId },
      request,
    });
  }
}

export async function createAssignment(actor: Actor, teacherId: string, input: CreateAssignment, request: Request) {
  if (!await repo.getTeacher(actor.schoolId, teacherId)) missing("Teacher");
  const keys = {
    academicYearId: input.academicYearId,
    classId: input.classId,
    sectionId: input.sectionId,
    subjectId: input.subjectId,
  };
  await assertAssignable(actor, teacherId, keys);

  const assignment = await getPrisma().teacherAssignment.create({
    data: { ...input, ...keys, schoolId: actor.schoolId, teacherId },
  });
  if (assignment.isClassTeacher) await demoteOtherClassTeachers(actor, keys, assignment.id, request);
  await audit(actor, request, "TEACHER_ASSIGNMENT_CREATED", "TEACHER_ASSIGNMENT", assignment.id);
  return assignment;
}

export async function updateAssignment(actor: Actor, assignmentId: string, input: UpdateAssignment, request: Request) {
  const existing = await repo.getAssignment(actor.schoolId, assignmentId);
  if (!existing) missing("Assignment");

  const keys = {
    academicYearId: input.academicYearId ?? existing.academicYearId,
    classId: input.classId ?? existing.classId,
    sectionId: input.sectionId ?? existing.sectionId,
    subjectId: input.subjectId ?? existing.subjectId,
  };
  await assertAssignable(actor, existing.teacherId, keys, assignmentId);

  const isClassTeacher = input.isClassTeacher ?? existing.isClassTeacher;
  const assignment = await getPrisma().teacherAssignment.update({
    where: { id: assignmentId },
    data: { ...input, ...keys, isClassTeacher },
  });
  if (isClassTeacher && !existing.isClassTeacher) await demoteOtherClassTeachers(actor, keys, assignment.id, request);
  await audit(actor, request, "TEACHER_ASSIGNMENT_UPDATED", "TEACHER_ASSIGNMENT", assignmentId);
  return assignment;
}
