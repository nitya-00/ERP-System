import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const placementInclude = {
  academicYear: { select: { id: true, name: true, status: true } },
  class: { select: { id: true, name: true } },
  section: { select: { id: true, name: true } },
} satisfies Prisma.EnrollmentInclude;

const studentInclude = {
  enrollments: { orderBy: { createdAt: "desc" as const }, include: placementInclude },
  guardians: { include: { guardian: true } },
} satisfies Prisma.StudentInclude;

export type StudentFilter = {
  q?: string;
  classId?: string;
  sectionId?: string;
  academicYearId?: string;
  status?: string;
  page: number;
  limit: number;
};

function studentWhere(schoolId: string, filter: StudentFilter): Prisma.StudentWhereInput {
  const search = filter.q
    ? {
        OR: [
          { firstName: { contains: filter.q, mode: "insensitive" as const } },
          { lastName: { contains: filter.q, mode: "insensitive" as const } },
          { admissionNumber: { contains: filter.q, mode: "insensitive" as const } },
        ],
      }
    : {};

  // Class, section and year filters only match the student's current placement.
  const placement =
    filter.classId || filter.sectionId || filter.academicYearId
      ? {
          enrollments: {
            some: {
              status: "ACTIVE" as const,
              ...(filter.classId ? { classId: filter.classId } : {}),
              ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
              ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
            },
          },
        }
      : {};

  return { schoolId, ...search, ...placement, ...(filter.status ? { status: filter.status as never } : {}) };
}

export async function listStudents(schoolId: string, filter: StudentFilter) {
  const where = studentWhere(schoolId, filter);
  const [rows, total] = await Promise.all([
    getPrisma().student.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: studentInclude,
    }),
    getPrisma().student.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export function getStudent(schoolId: string, id: string) {
  return getPrisma().student.findFirst({ where: { id, schoolId }, include: studentInclude });
}

export function findStudentByAdmissionNumber(schoolId: string, admissionNumber: string) {
  return getPrisma().student.findFirst({ where: { schoolId, admissionNumber } });
}

export function getAcademicYear(schoolId: string, id: string) {
  return getPrisma().academicYear.findFirst({ where: { id, schoolId } });
}

export function getSchoolClass(schoolId: string, id: string) {
  return getPrisma().schoolClass.findFirst({ where: { id, schoolId } });
}

export function getSection(schoolId: string, id: string) {
  return getPrisma().section.findFirst({ where: { id, schoolId }, select: { id: true, classId: true, name: true } });
}

/** A class's active sections, by name — used to pair sections during promotion. */
export function listClassSections(schoolId: string, classId: string) {
  return getPrisma().section.findMany({
    where: { schoolId, classId, status: "ACTIVE" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

/** Sections a teacher is actually assigned to this year — the teacher's student visibility. */
export async function findTeacherSectionIds(schoolId: string, userId: string) {
  const teacher = await getPrisma().teacher.findFirst({ where: { schoolId, userId }, select: { id: true } });
  if (!teacher) return [];
  const assignments = await getPrisma().teacherAssignment.findMany({
    where: { schoolId, teacherId: teacher.id, status: "ACTIVE" },
    select: { sectionId: true },
    distinct: ["sectionId"],
  });
  return assignments.map(({ sectionId }) => sectionId);
}

/** Students a guardian may see, resolved only through the GuardianStudent link. */
export async function findLinkedStudentIds(schoolId: string, user: { id: string; email: string }) {
  const guardians = await getPrisma().guardian.findMany({
    where: { schoolId, OR: [{ userId: user.id }, { email: user.email }] },
    select: { id: true },
  });
  if (guardians.length === 0) return [];
  const links = await getPrisma().guardianStudent.findMany({
    where: { schoolId, guardianId: { in: guardians.map(({ id }) => id) } },
    select: { studentId: true },
  });
  return [...new Set(links.map(({ studentId }) => studentId))];
}

