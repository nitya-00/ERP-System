import type { Request } from "express";
import { AppError } from "../../common/errors/app-error.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./payroll.repository.js";
import type { PayslipUpdate, RunCreate, RunTransition, StructureInput, StructureUpdate } from "./payroll.schema.js";

type Actor = { id: string; schoolId: string; permissions: string[] };
type StructureRow = Awaited<ReturnType<typeof repo.listStructures>>[number];

const ELIGIBLE_PERSON_STATUS = new Set(["ACTIVE", "ON_LEAVE"]);

/** Money is rounded to paise once, at computation time — no float drift downstream. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Inclusive overlap of [start, end] with [from, to] in calendar days; 0 when disjoint. */
export function overlapDays(start: Date, end: Date, from: Date, to: Date): number {
  const s = Math.max(start.getTime(), from.getTime());
  const e = Math.min(end.getTime(), to.getTime());
  if (e < s) return 0;
  return Math.floor((e - s) / 86_400_000) + 1;
}

function missing(): never {
  throw new AppError("NOT_FOUND", "Record was not found in your school.", 404);
}

async function audit(actor: Actor, request: Request, action: string, entityId: string, newValue?: Record<string, unknown>) {
  await recordAuditEvent({ schoolId: actor.schoolId, actorId: actor.id, action, entityType: "PAYROLL", entityId, newValue, request });
}

function personName(row: { firstName: string; middleName?: string | null; lastName: string }) {
  return [row.firstName, row.middleName, row.lastName].filter(Boolean).join(" ");
}

/** One structure per person is a DB rule; a race answers 409, not a stack trace. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}

/* -------------------------------------------------- structures */

export async function listStructures(actor: Actor, filter: { status?: string; q?: string }) {
  return repo.listStructures(actor.schoolId, filter);
}

export async function createStructure(actor: Actor, input: StructureInput, request: Request) {
  if (input.teacherId && !(await repo.getTeacher(actor.schoolId, input.teacherId))) {
    throw new AppError("NOT_FOUND", "Teacher was not found in your school.", 404);
  }
  if (input.staffId && !(await repo.getStaff(actor.schoolId, input.staffId))) {
    throw new AppError("NOT_FOUND", "Staff record was not found in your school.", 404);
  }
  if (await repo.findPersonStructure(actor.schoolId, input.teacherId, input.staffId)) {
    throw new AppError("CONFLICT", "This person already has a salary structure — edit it instead.", 409);
  }

  try {
    const structure = await getPrisma().salaryStructure.create({
      data: {
        schoolId: actor.schoolId,
        teacherId: input.teacherId,
        staffId: input.staffId,
        base: input.base,
        allowances: input.allowances ?? 0,
        status: input.status ?? "ACTIVE",
      },
      include: { teacher: { select: { firstName: true, lastName: true } }, staff: { select: { firstName: true, lastName: true } } },
    });
    await audit(actor, request, "SALARY_STRUCTURE_CREATED", structure.id, { base: input.base, allowances: input.allowances ?? 0 });
    return structure;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("CONFLICT", "This person already has a salary structure — edit it instead.", 409);
    }
    throw error;
  }
}

export async function updateStructure(actor: Actor, id: string, input: StructureUpdate, request: Request) {
  const existing = await repo.getStructure(actor.schoolId, id);
  if (!existing) missing();

  const structure = await getPrisma().salaryStructure.update({
    where: { id },
    data: {
      ...(input.base !== undefined ? { base: input.base } : {}),
      ...(input.allowances !== undefined ? { allowances: input.allowances } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: { teacher: { select: { firstName: true, lastName: true } }, staff: { select: { firstName: true, lastName: true } } },
  });
  await audit(actor, request, "SALARY_STRUCTURE_UPDATED", id, input as Record<string, unknown>);
  return structure;
}

/* -------------------------------------------------- runs */

/**
 * Generate one month's payslips from ACTIVE structures whose person is
 * employed (ACTIVE/ON_LEAVE). Approved UNPAID leave inside the month
 * deducts per-day: gross / days-in-month × overlap days.
 */
async function buildPayslips(schoolId: string, year: number, month: number) {
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 0)); // last day, 00:00Z
  const dim = daysInMonth(year, month);

  const structures = (await repo.listStructures(schoolId, { status: "ACTIVE" })).filter((s) => {
    const person = s.teacher ?? s.staff;
    return person && ELIGIBLE_PERSON_STATUS.has(person.status);
  });

  const leaves = await repo.unpaidLeavesIn(schoolId, monthStart, monthEnd);
  const unpaidByPerson = new Map<string, number>();
  for (const leave of leaves) {
    const key = leave.teacherId ?? leave.staffId;
    if (!key) continue;
    const days = overlapDays(leave.startDate, leave.endDate, monthStart, monthEnd);
    unpaidByPerson.set(key, (unpaidByPerson.get(key) ?? 0) + days);
  }

  return structures.map((s: StructureRow) => {
    const base = Number(s.base);
    const allowances = Number(s.allowances);
    const gross = round2(base + allowances);
    const personKey = s.teacherId ?? s.staffId ?? "";
    const unpaidDays = Math.min(unpaidByPerson.get(personKey) ?? 0, dim);
    const leaveDeduction = unpaidDays > 0 ? round2((gross / dim) * unpaidDays) : 0;
    return {
      teacherId: s.teacherId,
      staffId: s.staffId,
      base,
      allowances,
      gross,
      unpaidLeaveDays: unpaidDays,
      leaveDeduction,
      net: round2(gross - leaveDeduction),
    };
  });
}

export async function createRun(actor: Actor, input: RunCreate, request: Request) {
  if (await repo.findRunForMonth(actor.schoolId, input.year, input.month)) {
    throw new AppError(
      "CONFLICT",
      `A payroll run for ${input.year}-${String(input.month).padStart(2, "0")} already exists — open it to post or regenerate.`,
      409,
    );
  }

  const payslips = await buildPayslips(actor.schoolId, input.year, input.month);
  if (payslips.length === 0) {
    throw new AppError(
      "CONFLICT",
      "No active salary structures for employed people — add salary structures before generating a run.",
      409,
    );
  }

  try {
    const run = await getPrisma().$transaction((tx) =>
      repo.createRun(
        tx,
        { schoolId: actor.schoolId, year: input.year, month: input.month, note: input.note ?? null, createdById: actor.id },
        payslips,
      ),
    );
    await audit(actor, request, "PAYROLL_RUN_CREATED", run.id, {
      year: input.year,
      month: input.month,
      payslips: payslips.length,
      totalNet: round2(payslips.reduce((sum, p) => sum + p.net, 0)),
    });
    return run;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("CONFLICT", "A payroll run for that month already exists.", 409);
    }
    throw error;
  }
}

/** DRAFT only: recompute every payslip from current structures and leave. */
export async function regenerateRun(actor: Actor, id: string, request: Request) {
  const run = await repo.findRun(actor.schoolId, id);
  if (!run) missing();
  if (run.status !== "DRAFT") {
    throw new AppError("CONFLICT", `Only draft runs can be regenerated — this one is ${run.status.toLowerCase()}.`, 409);
  }

  const target = await getPrisma().payrollRun.findFirstOrThrow({ where: { id }, select: { year: true, month: true } });
  const payslips = await buildPayslips(actor.schoolId, target.year, target.month);
  await getPrisma().$transaction((tx) => repo.replacePayslips(tx, id, actor.schoolId, payslips));
  await audit(actor, request, "PAYROLL_RUN_REGENERATED", id, {
    payslips: payslips.length,
    totalNet: round2(payslips.reduce((sum, p) => sum + p.net, 0)),
  });
  return { id, regenerated: payslips.length };
}

/** Forward-only: DRAFT→POSTED→PAID. Nothing ever moves backwards. */
export async function transitionRun(actor: Actor, id: string, input: RunTransition, request: Request) {
  const run = await repo.findRun(actor.schoolId, id);
  if (!run) missing();

  const allowed: Record<string, string[]> = { DRAFT: ["POSTED"], POSTED: ["PAID"] };
  if (!allowed[run.status]?.includes(input.status)) {
    const from = run.status.toLowerCase();
    const to = input.status.toLowerCase();
    throw new AppError("CONFLICT", `A ${from} run cannot move to ${to} — runs only move forward.`, 409);
  }

  const updated = await getPrisma().payrollRun.update({
    where: { id },
    data: input.status === "POSTED" ? { status: "POSTED", postedAt: new Date() } : { status: "PAID", paidAt: new Date() },
  });
  await audit(
    actor,
    request,
    input.status === "POSTED" ? "PAYROLL_RUN_POSTED" : "PAYROLL_RUN_PAID",
    id,
    { from: run.status, to: input.status },
  );
  return updated;
}

/** Manual adjustment (advance recovery, penalty) while the run is still DRAFT. */
export async function updatePayslip(actor: Actor, id: string, input: PayslipUpdate, request: Request) {
  const slip = await repo.getPayslip(actor.schoolId, id);
  if (!slip) missing();
  if (slip.run.status !== "DRAFT") {
    throw new AppError("CONFLICT", `Payslip amounts are frozen once a run is ${slip.run.status.toLowerCase()}.`, 409);
  }

  const gross = Number(slip.gross);
  const leaveDeduction = Number(slip.leaveDeduction);
  const maxDeduction = round2(gross - leaveDeduction);
  if (input.otherDeduction > maxDeduction) {
    throw new AppError("VALIDATION_ERROR", `Deduction cannot exceed the net before adjustment (₹${maxDeduction}).`, 400);
  }

  const net = round2(gross - leaveDeduction - input.otherDeduction);
  const updated = await getPrisma().$transaction((tx) => repo.updatePayslip(tx, id, { otherDeduction: input.otherDeduction, net }));
  await audit(actor, request, "PAYSLIP_UPDATED", id, { otherDeduction: input.otherDeduction, net });
  return updated;
}

/* -------------------------------------------------- reads */

export async function listRuns(actor: Actor) {
  const runs = await repo.listRuns(actor.schoolId);
  return runs.map((run) => ({
    id: run.id,
    year: run.year,
    month: run.month,
    status: run.status,
    note: run.note,
    postedAt: run.postedAt,
    paidAt: run.paidAt,
    createdAt: run.createdAt,
    payslipCount: run._count.payslips,
    totalNet: round2(run.payslips.reduce((sum, p) => sum + Number(p.net), 0)),
  }));
}

export async function getRun(actor: Actor, id: string) {
  const run = await repo.getRun(actor.schoolId, id);
  if (!run) missing();
  const payslips = run.payslips.map((slip) => ({
    id: slip.id,
    side: slip.teacher ? "Teacher" : "Staff",
    personId: slip.teacherId ?? slip.staffId,
    name: personName(slip.teacher ?? slip.staff!),
    employeeNumber: (slip.teacher ?? slip.staff)!.employeeNumber,
    base: Number(slip.base),
    allowances: Number(slip.allowances),
    gross: Number(slip.gross),
    unpaidLeaveDays: slip.unpaidLeaveDays,
    leaveDeduction: Number(slip.leaveDeduction),
    otherDeduction: Number(slip.otherDeduction),
    net: Number(slip.net),
  }));
  return {
    id: run.id,
    year: run.year,
    month: run.month,
    status: run.status,
    note: run.note,
    postedAt: run.postedAt,
    paidAt: run.paidAt,
    payslips,
    totals: {
      gross: round2(payslips.reduce((s, p) => s + p.gross, 0)),
      leaveDeduction: round2(payslips.reduce((s, p) => s + p.leaveDeduction, 0)),
      otherDeduction: round2(payslips.reduce((s, p) => s + p.otherDeduction, 0)),
      net: round2(payslips.reduce((s, p) => s + p.net, 0)),
    },
  };
}
