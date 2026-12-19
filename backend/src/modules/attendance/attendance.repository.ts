import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

export const sessionInclude = {
  class: { select: { id: true, name: true } },
  section: { select: { id: true, name: true } },
  academicYear: { select: { id: true, name: true } },
  records: {
    orderBy: { student: { lastName: "asc" as const } },
    include: {
      student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true } },
    },
  },
} satisfies Prisma.AttendanceSessionInclude;

export function findTeacherSectionIds(schoolId: string, userId: string) {
  return getPrisma()
    .teacher.findFirst({ where: { schoolId, userId }, select: { id: true } })
    .then(async (teacher) => {
      if (!teacher) return [];
      const assignments = await getPrisma().teacherAssignment.findMany({
        where: { schoolId, teacherId: teacher.id, status: "ACTIVE" },
        select: { sectionId: true },
        distinct: ["sectionId"],
      });
      return assignments.map(({ sectionId }) => sectionId);
    });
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

export function findSessionByKey(
  schoolId: string,
  keys: { academicYearId: string; classId: string; sectionId: string; date: Date },
) {
  return getPrisma().attendanceSession.findFirst({ where: { schoolId, ...keys }, include: sessionInclude });
}

export function getSession(schoolId: string, id: string) {
  return getPrisma().attendanceSession.findFirst({ where: { id, schoolId }, include: sessionInclude });
}

export async function listSessions(
  schoolId: string,
  filter: {
    classId?: string;
    sectionId?: string;
    academicYearId?: string;
    date?: Date;
    from?: Date;
    to?: Date;
    page: number;
    limit: number;
    sectionIds?: string[];
  },
) {
  const where: Prisma.AttendanceSessionWhereInput = {
    schoolId,
    ...(filter.sectionIds ? { sectionId: { in: filter.sectionIds } } : {}),
    ...(filter.classId ? { classId: filter.classId } : {}),
    ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
    ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
    ...(filter.date ? { date: filter.date } : {}),
    ...(filter.from || filter.to
      ? { date: { ...(filter.from ? { gte: filter.from } : {}), ...(filter.to ? { lte: filter.to } : {}) } }
      : {}),
  };

  const [rows, total] = await Promise.all([
    getPrisma().attendanceSession.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: sessionInclude,
    }),
    getPrisma().attendanceSession.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

/** Students whose current placement is this section for this academic year. */
export function findSectionRoster(schoolId: string, sectionId: string, academicYearId: string) {
  return getPrisma().student.findMany({
    where: { schoolId, status: "ACTIVE", enrollments: { some: { status: "ACTIVE", sectionId, academicYearId } } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      admissionNumber: true,
      firstName: true,
      middleName: true,
      lastName: true,
      enrollments: {
        where: { status: "ACTIVE", sectionId, academicYearId },
        select: { rollNumber: true },
        take: 1,
      },
    },
  });
}

/** A guardian's children, resolved only through GuardianStudent. */
export async function findLinkedStudentIds(schoolId: string, guardianIds: string[]) {
  if (guardianIds.length === 0) return [];
  const links = await getPrisma().guardianStudent.findMany({
    where: { schoolId, guardianId: { in: guardianIds } },
    select: { studentId: true },
  });
  return [...new Set(links.map(({ studentId }) => studentId))];
}

export function findStudentAttendance(studentId: string, schoolId: string, take: number) {
  return getPrisma().attendanceRecord.findMany({
    where: { studentId, schoolId },
    orderBy: { session: { date: "desc" } },
    take,
    include: { session: { select: { id: true, date: true, classId: true, sectionId: true, academicYearId: true } } },
  });
}

export function findStudentPlacements(studentIds: string[], schoolId: string) {
  return getPrisma().student.findMany({
    where: { id: { in: studentIds }, schoolId },
    select: {
      id: true,
      admissionNumber: true,
      firstName: true,
      middleName: true,
      lastName: true,
      enrollments: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          academicYear: { select: { id: true, name: true } },
          class: { select: { id: true, name: true } },
          section: { select: { id: true, name: true } },
          rollNumber: true,
        },
      },
    },
  });
}
