import { getPrisma } from "../../config/database.js";

export function listStaff(schoolId: string, filter: { status?: string; q?: string }) {
  const search = filter.q
    ? {
        OR: [
          { firstName: { contains: filter.q, mode: "insensitive" as const } },
          { lastName: { contains: filter.q, mode: "insensitive" as const } },
          { employeeNumber: { contains: filter.q, mode: "insensitive" as const } },
          { designation: { contains: filter.q, mode: "insensitive" as const } },
          { department: { contains: filter.q, mode: "insensitive" as const } },
        ],
      }
    : {};

  return getPrisma().staff.findMany({
    where: { schoolId, ...(filter.status ? { status: filter.status as never } : {}), ...search },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

export function getStaff(schoolId: string, id: string) {
  return getPrisma().staff.findFirst({ where: { id, schoolId } });
}

export function findStaffByEmployeeNumber(schoolId: string, employeeNumber: string) {
  return getPrisma().staff.findFirst({ where: { schoolId, employeeNumber } });
}
