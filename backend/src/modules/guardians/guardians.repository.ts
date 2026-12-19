import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

export function getGuardian(schoolId: string, id: string) {
  return getPrisma().guardian.findFirst({
    where: { id, schoolId },
    include: { students: { include: { student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } } } } },
  });
}

export function findGuardianLink(schoolId: string, guardianId: string, studentId: string) {
  return getPrisma().guardianStudent.findFirst({ where: { schoolId, guardianId, studentId } });
}

export async function listGuardians(schoolId: string, filter: { q?: string; page: number; limit: number }) {
  const where: Prisma.GuardianWhereInput = {
    schoolId,
    ...(filter.q
      ? {
          OR: [
            { firstName: { contains: filter.q, mode: "insensitive" as const } },
            { lastName: { contains: filter.q, mode: "insensitive" as const } },
            { phone: { contains: filter.q } },
            { email: { contains: filter.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    getPrisma().guardian.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: {
        students: { include: { student: { select: { id: true, admissionNumber: true, firstName: true, lastName: true } } } },
      },
    }),
    getPrisma().guardian.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

/** Guardians an ERP user is: the linked profile, or the one sharing the login address. */
export function findGuardianForUser(schoolId: string, user: { id: string; email: string }) {
  return getPrisma().guardian.findFirst({ where: { schoolId, OR: [{ userId: user.id }, { email: user.email }] } });
}
