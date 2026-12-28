import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./leave.repository.js";
import type {
  applyLeaveSchema,
  decisionSchema,
  listLeaveQuerySchema,
  recordLeaveSchema,
} from "./leave.schema.js";

type Actor = { id: string; schoolId: string; permissions: string[] };
type ApplyLeave = z.infer<typeof applyLeaveSchema>;
type RecordLeave = z.infer<typeof recordLeaveSchema>;
type Decision = z.infer<typeof decisionSchema>;
type ListQuery = z.infer<typeof listLeaveQuerySchema>;

const MAX_LEAVE_DAYS = 180;

/** Inclusive calendar-day count: Mon→Wed is 3 days. */
export function leaveDays(start: Date, end: Date): number {
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

function missing(): never {
  throw new AppError("NOT_FOUND", "Leave application was not found in your school.", 404);
}

async function audit(actor: Actor, request: Request, action: string, entityId: string, newValue?: Record<string, unknown>) {
  await recordAuditEvent({ schoolId: actor.schoolId, actorId: actor.id, action, entityType: "LEAVE_APPLICATION", entityId, newValue, request });
}

function assertRange(start: Date, end: Date) {
  const days = leaveDays(start, end);
  if (days < 1) {
    throw new AppError("VALIDATION_ERROR", "End date cannot be before the start date.", 400);
  }
  if (days > MAX_LEAVE_DAYS) {
    throw new AppError("VALIDATION_ERROR", `A single leave request cannot span more than ${MAX_LEAVE_DAYS} days.`, 400);
  }
  return days;
}

export async function listForAdmin(actor: Actor, query: ListQuery) {
  return repo.listAll(actor.schoolId, query);
}

/** The signed-in teacher's own applications — applicants come from the session. */
export async function listMine(actor: Actor) {
  const teacher = await repo.getTeacherByUserId(actor.schoolId, actor.id);
  if (!teacher) {
    throw new AppError("NOT_FOUND", "You do not have a teaching record, so there is no leave history to show.", 404);
  }
  return repo.listMine(actor.schoolId, teacher.id);
}

export async function applySelf(actor: Actor, input: ApplyLeave, request: Request) {
  const teacher = await repo.getTeacherByUserId(actor.schoolId, actor.id);
  if (!teacher) {
    throw new AppError("NOT_FOUND", "Only teachers with a staff record can apply for leave.", 404);
  }
  const days = assertRange(input.startDate, input.endDate);

  const application = await getPrisma().leaveApplication.create({
    data: {
      schoolId: actor.schoolId,
      teacherId: teacher.id,
      kind: input.kind,
      startDate: input.startDate,
      endDate: input.endDate,
      days,
      reason: input.reason ?? null,
      status: "PENDING",
    },
  });
  await audit(actor, request, "LEAVE_REQUESTED", application.id, { days, kind: input.kind });
  return application;
}

/** Admin records leave for a teacher or staff member, optionally approved outright. */
export async function recordFor(actor: Actor, input: RecordLeave, request: Request) {
  const days = assertRange(input.startDate, input.endDate);
  if (input.teacherId && !(await repo.getTeacher(actor.schoolId, input.teacherId))) {
    throw new AppError("NOT_FOUND", "Teacher was not found in your school.", 404);
  }
  if (input.staffId && !(await repo.getStaff(actor.schoolId, input.staffId))) {
    throw new AppError("NOT_FOUND", "Staff record was not found in your school.", 404);
  }

  const application = await getPrisma().leaveApplication.create({
    data: {
      schoolId: actor.schoolId,
      teacherId: input.teacherId,
      staffId: input.staffId,
      kind: input.kind,
      startDate: input.startDate,
      endDate: input.endDate,
      days,
      reason: input.reason ?? null,
      status: input.status ?? "PENDING",
      ...(input.status === "APPROVED" ? { decidedById: actor.id, decidedAt: new Date() } : {}),
    },
  });
  await audit(actor, request, input.status === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REQUESTED", application.id, { days, kind: input.kind });
  return application;
}

/** PENDING → APPROVED/REJECTED by an admin; decided rows never flip back. */
export async function decide(actor: Actor, id: string, input: Decision, request: Request) {
  const existing = await repo.getLeave(actor.schoolId, id);
  if (!existing) missing();
  if (existing.status !== "PENDING") {
    throw new AppError("CONFLICT", `This leave request is already ${existing.status.toLowerCase()}.`, 409);
  }

  const application = await getPrisma().leaveApplication.update({
    where: { id },
    data: {
      status: input.status,
      decidedById: actor.id,
      decidedAt: new Date(),
      decisionNote: input.note ?? null,
    },
  });
  await audit(actor, request, input.status === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED", id, {
    note: input.note,
  });
  return application;
}

/**
 * The owner withdraws their own PENDING request; admins may withdraw any.
 * Approved and rejected rows are history and stay untouched.
 */
export async function cancel(actor: Actor, id: string, request: Request) {
  const existing = await repo.getLeave(actor.schoolId, id);
  if (!existing) missing();

  const isManager = actor.permissions.includes("LEAVE_MANAGE");
  if (existing.teacherId) {
    const mine = await repo.getTeacherByUserId(actor.schoolId, actor.id);
    if (!isManager && mine?.id !== existing.teacherId) {
      throw new AppError("FORBIDDEN", "You can only withdraw your own leave requests.", 403);
    }
  } else if (!isManager) {
    throw new AppError("FORBIDDEN", "Only an admin can change staff leave records.", 403);
  }

  if (existing.status !== "PENDING") {
    throw new AppError("CONFLICT", `Only pending requests can be withdrawn — this one is ${existing.status.toLowerCase()}.`, 409);
  }

  const application = await getPrisma().leaveApplication.update({ where: { id }, data: { status: "CANCELLED" } });
  await audit(actor, request, "LEAVE_CANCELLED", id);
  return application;
}
