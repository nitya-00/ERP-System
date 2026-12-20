import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const structureInclude = {
  academicYear: { select: { id: true, name: true } },
  class: { select: { id: true, name: true } },
  items: { orderBy: { label: "asc" as const }, select: { id: true, label: true, amount: true } },
} satisfies Prisma.FeeStructureInclude;

const invoiceInclude = {
  student: {
    select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true },
  },
  academicYear: { select: { id: true, name: true } },
  structure: { select: { id: true, name: true } },
  items: { select: { id: true, label: true, amount: true } },
  payments: {
    orderBy: { paidAt: "desc" as const },
    select: {
      id: true,
      amount: true,
      method: true,
      transactionRef: true,
      receiptNumber: true,
      note: true,
      paidAt: true,
      recordedById: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

export async function listStructures(
  schoolId: string,
  filter: { academicYearId?: string; classId?: string; status?: string; page: number; limit: number },
) {
  const where: Prisma.FeeStructureWhereInput = {
    schoolId,
    ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
    ...(filter.classId ? { classId: filter.classId } : {}),
    ...(filter.status ? { status: filter.status as never } : {}),
  };
  const [rows, total] = await Promise.all([
    getPrisma().feeStructure.findMany({
      where,
      orderBy: [{ academicYear: { startDate: "desc" } }, { class: { displayOrder: "asc" } }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: structureInclude,
    }),
    getPrisma().feeStructure.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export function getStructure(schoolId: string, id: string) {
  return getPrisma().feeStructure.findFirst({ where: { id, schoolId }, include: structureInclude });
}

export function getAcademicYear(schoolId: string, id: string) {
  return getPrisma().academicYear.findFirst({ where: { id, schoolId } });
}

export function getSchoolClass(schoolId: string, id: string) {
  return getPrisma().schoolClass.findFirst({ where: { id, schoolId } });
}

export function getSection(schoolId: string, id: string) {
  return getPrisma().section.findFirst({ where: { id, schoolId }, select: { id: true, classId: true } });
}

/** Students with an active placement in the structure's class for its year. */
export function findStructureRoster(schoolId: string, classId: string, academicYearId: string, sectionId?: string) {
  return getPrisma().student.findMany({
    where: {
      schoolId,
      status: "ACTIVE",
      enrollments: {
        some: {
          status: "ACTIVE",
          classId,
          academicYearId,
          ...(sectionId ? { sectionId } : {}),
        },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true },
  });
}

/** Students who already hold an invoice generated from this structure. */
export async function findAlreadyInvoiced(schoolId: string, structureId: string, studentIds: string[]) {
  if (studentIds.length === 0) return [] as string[];
  const existing = await getPrisma().invoice.findMany({
    where: { schoolId, structureId, studentId: { in: studentIds } },
    select: { studentId: true },
  });
  return existing.map(({ studentId }) => studentId);
}

export async function listInvoices(
  schoolId: string,
  filter: { studentId?: string; academicYearId?: string; q?: string; studentIds?: string[]; page: number; limit: number },
) {
  const where: Prisma.InvoiceWhereInput = {
    schoolId,
    ...(filter.studentIds ? { studentId: { in: filter.studentIds } } : {}),
    ...(filter.studentId ? { studentId: filter.studentId } : {}),
    ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
    ...(filter.q
      ? {
          OR: [
            { invoiceNumber: { contains: filter.q, mode: "insensitive" as const } },
            { student: { firstName: { contains: filter.q, mode: "insensitive" as const } } },
            { student: { lastName: { contains: filter.q, mode: "insensitive" as const } } },
            { student: { admissionNumber: { contains: filter.q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    getPrisma().invoice.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { invoiceNumber: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: invoiceInclude,
    }),
    getPrisma().invoice.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export function getInvoice(schoolId: string, id: string) {
  return getPrisma().invoice.findFirst({ where: { id, schoolId }, include: invoiceInclude });
}

export function countInvoices(schoolId: string) {
  return getPrisma().invoice.count({ where: { schoolId } });
}

export function countPayments(schoolId: string) {
  return getPrisma().payment.count({ where: { schoolId } });
}

export function findPaymentByReceipt(schoolId: string, receiptNumber: string) {
  return getPrisma().payment.findFirst({ where: { schoolId, receiptNumber }, select: { id: true } });
}

/** A guardian's children, resolved only through GuardianStudent. */
export function findLinkedStudentIds(schoolId: string, actor: { id: string; email: string }) {
  return getPrisma()
    .guardian.findMany({ where: { schoolId, OR: [{ userId: actor.id }, { email: actor.email }] }, select: { id: true } })
    .then(async (guardians) => {
      if (guardians.length === 0) return [] as string[];
      const links = await getPrisma().guardianStudent.findMany({
        where: { schoolId, guardianId: { in: guardians.map(({ id }) => id) } },
        select: { studentId: true },
      });
      return [...new Set(links.map(({ studentId }) => studentId))];
    });
}
