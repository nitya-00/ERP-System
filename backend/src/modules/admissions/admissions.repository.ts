import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const applicationInclude = {
  academicYear: { select: { id: true, name: true, status: true } },
  appliedClass: { select: { id: true, name: true } },
  student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } },
} satisfies Prisma.AdmissionApplicationInclude;

export type ApplicationFilter = {
  status?: string;
  academicYearId?: string;
  q?: string;
  page: number;
  limit: number;
};

export async function listApplications(schoolId: string, filter: ApplicationFilter) {
  const where: Prisma.AdmissionApplicationWhereInput = {
    schoolId,
    ...(filter.status ? { status: filter.status as never } : {}),
    ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
    ...(filter.q
      ? {
          OR: [
            { firstName: { contains: filter.q, mode: "insensitive" as const } },
            { lastName: { contains: filter.q, mode: "insensitive" as const } },
            { applicationNumber: { contains: filter.q, mode: "insensitive" as const } },
            { guardianLastName: { contains: filter.q, mode: "insensitive" as const } },
            { guardianPhone: { contains: filter.q } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    getPrisma().admissionApplication.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: applicationInclude,
    }),
    getPrisma().admissionApplication.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export function getApplication(schoolId: string, id: string) {
  return getPrisma().admissionApplication.findFirst({ where: { id, schoolId }, include: applicationInclude });
}

export function countApplications(schoolId: string) {
  return getPrisma().admissionApplication.count({ where: { schoolId } });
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

/** Reuse a guardian already held by the school instead of duplicating a person. */
export function findGuardianByContact(schoolId: string, phone: string, firstName: string, lastName: string) {
  return getPrisma().guardian.findFirst({
    where: { schoolId, phone, firstName, lastName },
    select: { id: true },
  });
}
