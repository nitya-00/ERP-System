import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const personSelect = {
  id: true,
  firstName: true,
  middleName: true,
  lastName: true,
  employeeNumber: true,
  status: true,
} as const;

const structureInclude = {
  teacher: { select: personSelect },
  staff: { select: personSelect },
} satisfies Prisma.SalaryStructureInclude;

const payslipInclude = {
  teacher: { select: personSelect },
  staff: { select: personSelect },
} satisfies Prisma.PayslipInclude;

export function listStructures(schoolId: string, filter: { status?: string; q?: string }) {
  const search = filter.q
    ? {
        OR: [
          { teacher: { firstName: { contains: filter.q, mode: "insensitive" as const } } },
          { teacher: { lastName: { contains: filter.q, mode: "insensitive" as const } } },
          { teacher: { employeeNumber: { contains: filter.q, mode: "insensitive" as const } } },
          { staff: { firstName: { contains: filter.q, mode: "insensitive" as const } } },
          { staff: { lastName: { contains: filter.q, mode: "insensitive" as const } } },
          { staff: { employeeNumber: { contains: filter.q, mode: "insensitive" as const } } },
        ],
      }
    : {};

  return getPrisma().salaryStructure.findMany({
    where: { schoolId, ...(filter.status ? { status: filter.status as never } : {}), ...search },
    orderBy: [{ createdAt: "desc" }],
    include: structureInclude,
  });
}

export function getStructure(schoolId: string, id: string) {
  return getPrisma().salaryStructure.findFirst({ where: { id, schoolId }, include: structureInclude });
}

/** The unique indexes make a second structure for one person impossible. */
export function findPersonStructure(schoolId: string, teacherId?: string, staffId?: string) {
  return getPrisma().salaryStructure.findFirst({
    where: { schoolId, ...(teacherId ? { teacherId } : { staffId }) },
    select: { id: true },
  });
}

export function getTeacher(schoolId: string, id: string) {
  return getPrisma().teacher.findFirst({ where: { id, schoolId }, select: { id: true, status: true } });
}

export function getStaff(schoolId: string, id: string) {
  return getPrisma().staff.findFirst({ where: { id, schoolId }, select: { id: true, status: true } });
}

/** Runs newest-first with payslip count and net total (summed in the service). */
export function listRuns(schoolId: string) {
  return getPrisma().payrollRun.findMany({
    where: { schoolId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: {
      _count: { select: { payslips: true } },
      payslips: { select: { net: true } },
    },
  });
}

export function getRun(schoolId: string, id: string) {
  return getPrisma().payrollRun.findFirst({
    where: { id, schoolId },
    include: {
      _count: { select: { payslips: true } },
      payslips: { include: payslipInclude, orderBy: [{ teacherId: "asc" }, { staffId: "asc" }] },
    },
  });
}

export function findRunForMonth(schoolId: string, year: number, month: number) {
  return getPrisma().payrollRun.findUnique({
    where: { schoolId_year_month: { schoolId, year, month } },
    select: { id: true, status: true },
  });
}

export function findRun(schoolId: string, id: string) {
  return getPrisma().payrollRun.findFirst({ where: { id, schoolId }, select: { id: true, status: true } });
}

export function getPayslip(schoolId: string, id: string) {
  return getPrisma().payslip.findFirst({
    where: { id, schoolId },
    include: { run: { select: { id: true, status: true, year: true, month: true } }, ...payslipInclude },
  });
}

/** Approved UNPAID leave overlapping a window — the payroll deduction input. */
export function unpaidLeavesIn(schoolId: string, from: Date, to: Date) {
  return getPrisma().leaveApplication.findMany({
    where: {
      schoolId,
      status: "APPROVED",
      kind: "UNPAID",
      startDate: { lte: to },
      endDate: { gte: from },
    },
    select: { teacherId: true, staffId: true, startDate: true, endDate: true },
  });
}

type Tx = Prisma.TransactionClient;

export async function createRun(
  tx: Tx,
  data: { schoolId: string; year: number; month: number; note?: string | null; createdById: string },
  payslips: Array<{
    teacherId?: string | null;
    staffId?: string | null;
    base: number;
    allowances: number;
    gross: number;
    unpaidLeaveDays: number;
    leaveDeduction: number;
    net: number;
  }>,
) {
  const run = await tx.payrollRun.create({ data });
  if (payslips.length) {
    await tx.payslip.createMany({
      data: payslips.map((p) => ({ ...p, schoolId: data.schoolId, runId: run.id })),
    });
  }
  return run;
}

/** Draft regeneration replaces the derived rows in place — the run never dies. */
export async function replacePayslips(
  tx: Tx,
  runId: string,
  schoolId: string,
  payslips: Array<{
    teacherId?: string | null;
    staffId?: string | null;
    base: number;
    allowances: number;
    gross: number;
    unpaidLeaveDays: number;
    leaveDeduction: number;
    net: number;
  }>,
) {
  await tx.payslip.deleteMany({ where: { runId } });
  if (payslips.length) {
    await tx.payslip.createMany({
      data: payslips.map((p) => ({ ...p, schoolId, runId })),
    });
  }
}

export function updateRun(tx: Tx, id: string, data: Partial<{ status: string; postedAt: Date; paidAt: Date }>) {
  return tx.payrollRun.update({ where: { id }, data: data as never });
}

export function updatePayslip(tx: Tx, id: string, data: { otherDeduction: number; net: number }) {
  return tx.payslip.update({ where: { id }, data });
}
