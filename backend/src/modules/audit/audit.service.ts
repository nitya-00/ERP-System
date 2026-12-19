import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

export function recordAuditEvent(input: {
  schoolId: string;
  actorId?: string;
  action: string;
  entityType?: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  request?: Request;
}) {
  return getPrisma().auditLog.create({
    data: {
      schoolId: input.schoolId,
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      oldValue: input.oldValue === undefined ? undefined : (input.oldValue as Prisma.InputJsonValue),
      newValue: input.newValue === undefined ? undefined : (input.newValue as Prisma.InputJsonValue),
      ipAddress: input.request?.ip,
      userAgent: input.request?.header("user-agent") ?? undefined,
    },
  });
}
