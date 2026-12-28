import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./staff.repository.js";
import type { createStaffSchema, listStaffQuerySchema, updateStaffSchema } from "./staff.schema.js";

type Actor = { id: string; schoolId: string };
type CreateStaff = z.infer<typeof createStaffSchema>;
type UpdateStaff = z.infer<typeof updateStaffSchema>;
type ListQuery = z.infer<typeof listStaffQuerySchema>;

function missing(): never {
  throw new AppError("NOT_FOUND", "Staff record was not found in your school.", 404);
}

async function audit(actor: Actor, request: Request, action: string, entityId: string) {
  await recordAuditEvent({ schoolId: actor.schoolId, actorId: actor.id, action, entityType: "STAFF", entityId, request });
}

export async function listStaff(actor: Actor, query: ListQuery) {
  return repo.listStaff(actor.schoolId, query);
}

export async function readStaff(actor: Actor, id: string) {
  const staff = await repo.getStaff(actor.schoolId, id);
  if (!staff) missing();
  return staff;
}

export async function createStaff(actor: Actor, input: CreateStaff, request: Request) {
  if (await repo.findStaffByEmployeeNumber(actor.schoolId, input.employeeNumber)) {
    throw new AppError("CONFLICT", "A staff member with that employee number already exists.", 409);
  }
  const staff = await getPrisma().staff.create({ data: { ...input, schoolId: actor.schoolId } });
  await audit(actor, request, "STAFF_CREATED", staff.id);
  return staff;
}

export async function updateStaff(actor: Actor, id: string, input: UpdateStaff, request: Request) {
  if (!await repo.getStaff(actor.schoolId, id)) missing();
  if (input.employeeNumber) {
    const clash = await repo.findStaffByEmployeeNumber(actor.schoolId, input.employeeNumber);
    if (clash && clash.id !== id) {
      throw new AppError("CONFLICT", "A staff member with that employee number already exists.", 409);
    }
  }
  const staff = await getPrisma().staff.update({ where: { id }, data: input });
  await audit(actor, request, "STAFF_UPDATED", id);
  return staff;
}
