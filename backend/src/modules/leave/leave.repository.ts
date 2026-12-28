import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const applicantInclude = {
  teacher: { select: { id: true, firstName: true, middleName: true, lastName: true, employeeNumber: true } },
  staff: { select: { id: true, firstName: true, middleName: true, lastName: true, employeeNumber: true } },
  decidedBy: { select: { id: true, displayName: true, email: true } },
} satisfies Prisma.LeaveApplicationInclude;

export function listAll(schoolId: string, filter: { status?: string; kind?: string; q?: string }) {
  const search = filter.q
    ? {
        OR: [
          { reason: { contains: filter.q, mode: "insensitive" as const } },
          { teacher: { firstName: { contains: filter.q, mode: "insensitive" as const } } },
          { teacher: { lastName: { contains: filter.q, mode: "insensitive" as const } } },
          { staff: { firstName: { contains: filter.q, mode: "insensitive" as const } } },
          { staff: { lastName: { contains: filter.q, mode: "insensitive" as const } } },
        ],
      }
    : {};

  return getPrisma().leaveApplication.findMany({
    where: {
      schoolId,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.kind ? { kind: filter.kind as never } : {}),
      ...search,
    },
    orderBy: [{ createdAt: "desc" }],
    include: applicantInclude,
  });
}

/** One teacher's own applications, newest first. */
export function listMine(schoolId: string, teacherId: string) {
  return getPrisma().leaveApplication.findMany({
    where: { schoolId, teacherId },
    orderBy: [{ createdAt: "desc" }],
    include: applicantInclude,
  });
}

export function getLeave(schoolId: string, id: string) {
  return getPrisma().leaveApplication.findFirst({ where: { id, schoolId }, include: applicantInclude });
}

/** The signed-in user's teaching record — the applicant for self-service leave. */
export function getTeacherByUserId(schoolId: string, userId: string) {
  return getPrisma().teacher.findFirst({
    where: { schoolId, userId },
    select: { id: true, firstName: true, lastName: true },
  });
}

export function getTeacher(schoolId: string, id: string) {
  return getPrisma().teacher.findFirst({ where: { id, schoolId }, select: { id: true } });
}

export function getStaff(schoolId: string, id: string) {
  return getPrisma().staff.findFirst({ where: { id, schoolId }, select: { id: true } });
}
