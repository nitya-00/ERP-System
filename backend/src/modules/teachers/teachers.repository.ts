import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const assignmentInclude = {
  academicYear: { select: { id: true, name: true, status: true } },
  class: { select: { id: true, name: true } },
  section: { select: { id: true, name: true } },
  subject: { select: { id: true, code: true, name: true } },
} satisfies Prisma.TeacherAssignmentInclude;

const teacherInclude = {
  assignments: {
    where: { status: "ACTIVE" as const },
    orderBy: [{ academicYear: { startDate: "desc" as const } }, { class: { displayOrder: "asc" as const } }],
    include: assignmentInclude,
  },
} satisfies Prisma.TeacherInclude;

export function listTeachers(schoolId: string, filter: { status?: string; q?: string }) {
  const search = filter.q
    ? {
        OR: [
          { firstName: { contains: filter.q, mode: "insensitive" as const } },
          { lastName: { contains: filter.q, mode: "insensitive" as const } },
          { employeeNumber: { contains: filter.q, mode: "insensitive" as const } },
          { email: { contains: filter.q, mode: "insensitive" as const } },
        ],
      }
    : {};

  return getPrisma().teacher.findMany({
    where: { schoolId, ...(filter.status ? { status: filter.status as never } : {}), ...search },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: teacherInclude,
  });
}

export function getTeacher(schoolId: string, id: string) {
  return getPrisma().teacher.findFirst({ where: { id, schoolId }, include: teacherInclude });
}

/** The signed-in user's own staff record — powers the teacher portal. */
export function getTeacherByUserId(schoolId: string, userId: string) {
  return getPrisma().teacher.findFirst({ where: { schoolId, userId }, include: teacherInclude });
}

export function findTeacherByEmployeeNumber(schoolId: string, employeeNumber: string) {
  return getPrisma().teacher.findFirst({ where: { schoolId, employeeNumber } });
}

export function getAcademicYear(schoolId: string, id: string) {
  return getPrisma().academicYear.findFirst({ where: { id, schoolId } });
}

export function getSchoolClass(schoolId: string, id: string) {
  return getPrisma().schoolClass.findFirst({ where: { id, schoolId } });
}

/** Sections know their class, which is how a section/class mismatch is rejected. */
export function getSection(schoolId: string, id: string) {
  return getPrisma().section.findFirst({ where: { id, schoolId }, select: { id: true, classId: true, name: true, status: true } });
}

export function getSubject(schoolId: string, id: string) {
  return getPrisma().subject.findFirst({ where: { id, schoolId } });
}

export function getClassSubject(schoolId: string, academicYearId: string, classId: string, subjectId: string) {
  return getPrisma().classSubject.findFirst({ where: { schoolId, academicYearId, classId, subjectId } });
}

export function getAssignment(schoolId: string, id: string) {
  return getPrisma().teacherAssignment.findFirst({ where: { id, schoolId }, include: assignmentInclude });
}

export function findDuplicateAssignment(
  schoolId: string,
  keys: { teacherId: string; academicYearId: string; classId: string; sectionId: string; subjectId: string },
) {
  return getPrisma().teacherAssignment.findFirst({ where: { schoolId, ...keys } });
}

/** A section may only have one active class teacher for an academic year. */
export function findOtherClassTeacher(
  schoolId: string,
  academicYearId: string,
  sectionId: string,
  excludeAssignmentId?: string,
) {
  return getPrisma().teacherAssignment.findMany({
    where: {
      schoolId,
      academicYearId,
      sectionId,
      isClassTeacher: true,
      status: "ACTIVE",
      ...(excludeAssignmentId ? { id: { not: excludeAssignmentId } } : {}),
    },
    include: { teacher: { select: { id: true, firstName: true, lastName: true } } },
  });
}
