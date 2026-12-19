import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import { provisionErpUser } from "../users/users.provisioning.js";
import { getGuardian, listGuardians } from "./guardians.repository.js";
import type {
  createGuardianSchema,
  guardianLoginSchema,
  guardianQuerySchema,
  updateGuardianSchema,
} from "./guardians.schema.js";

type Actor = { id: string; schoolId: string; email: string };
type CreateGuardian = z.infer<typeof createGuardianSchema>;
type UpdateGuardian = z.infer<typeof updateGuardianSchema>;
type GuardianQuery = z.infer<typeof guardianQuerySchema>;
type GuardianLogin = z.infer<typeof guardianLoginSchema>;

function missing(): never {
  throw new AppError("NOT_FOUND", "That guardian was not found in your school.", 404);
}

export async function list(actor: Actor, query: GuardianQuery) {
  return listGuardians(actor.schoolId, query);
}

export async function create(actor: Actor, input: CreateGuardian, request: Request) {
  const guardian = await getPrisma().guardian.create({ data: { ...input, schoolId: actor.schoolId } });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "GUARDIAN_CREATED",
    entityType: "GUARDIAN",
    entityId: guardian.id,
    newValue: { firstName: guardian.firstName, lastName: guardian.lastName, phone: guardian.phone },
    request,
  });
  return guardian;
}

export async function update(actor: Actor, id: string, input: UpdateGuardian, request: Request) {
  const existing = await getGuardian(actor.schoolId, id);
  if (!existing) missing();
  const guardian = await getPrisma().guardian.update({ where: { id }, data: input });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "GUARDIAN_UPDATED",
    entityType: "GUARDIAN",
    entityId: id,
    oldValue: { phone: existing.phone, email: existing.email, occupation: existing.occupation },
    newValue: input,
    request,
  });
  return guardian;
}

/**
 * Gives a guardian their parent-portal login and records which Guardian profile
 * the account belongs to. Idempotent, exactly like the teacher login.
 */
export async function provisionLogin(actor: Actor, id: string, input: GuardianLogin, request: Request) {
  const guardian = await getGuardian(actor.schoolId, id);
  if (!guardian) missing();

  const email = input.email ?? guardian.email;
  if (!email) {
    throw new AppError("VALIDATION_ERROR", "The guardian needs an email address before a login can be created.", 400);
  }

  if (guardian.userId) {
    const linked = await getPrisma().user.findFirst({ where: { id: guardian.userId, schoolId: actor.schoolId } });
    if (linked && linked.email !== email) {
      throw new AppError("CONFLICT", "This guardian's login already exists with a different email address.", 409);
    }
    if (linked) return { email, userId: linked.id, password: null as string | null, alreadyProvisioned: true };
  }

  const { user, password } = await provisionErpUser({
    schoolId: actor.schoolId,
    email,
    role: "PARENT",
    displayName: `${guardian.firstName} ${guardian.lastName}`,
    password: input.password,
  });

  await getPrisma().guardian.update({ where: { id: guardian.id }, data: { userId: user.id, email } });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "GUARDIAN_LOGIN_PROVISIONED",
    entityType: "GUARDIAN",
    entityId: guardian.id,
    newValue: { email, userId: user.id },
    request,
  });

  return { email, userId: user.id, password: input.password ? null : password, alreadyProvisioned: false };
}
