import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./notices.repository.js";
import { canViewNotice, isNoticeVisible, type NoticeAudienceValue } from "./notices.scope.js";
import type {
  createNoticeSchema,
  listNotificationsQuerySchema,
  listNoticesQuerySchema,
  updateNoticeSchema,
} from "./notices.schema.js";

type Actor = AuthenticatedUser;
type CreateNotice = z.infer<typeof createNoticeSchema>;
type UpdateNotice = z.infer<typeof updateNoticeSchema>;
type ListNotices = z.infer<typeof listNoticesQuerySchema>;
type ListNotifications = z.infer<typeof listNotificationsQuerySchema>;

function missing(entity: string): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

function audiencesOf(notice: { audiences: Array<{ type: string; role: string | null; classId: string | null; sectionId: string | null }> }): NoticeAudienceValue[] {
  return notice.audiences.map((audience) => {
    if (audience.type === "ROLE") return { type: "ROLE" as const, role: audience.role ?? "" };
    if (audience.type === "CLASS") return { type: "CLASS" as const, classId: audience.classId ?? "" };
    if (audience.type === "SECTION") return { type: "SECTION" as const, sectionId: audience.sectionId ?? "" };
    return { type: "ALL" as const };
  });
}

/* --------------------------------- reads ---------------------------------- */

export async function list(actor: Actor, query: ListNotices) {
  const viewer = await repo.findViewerContext(actor.schoolId, actor);
  const page = await repo.listNotices(actor.schoolId, query, viewer, new Date());
  return { items: page.rows, total: page.total, page: page.page, limit: page.limit };
}

export async function read(actor: Actor, id: string) {
  const notice = await repo.getNotice(actor.schoolId, id);
  if (!notice) missing("Notice");
  const viewer = await repo.findViewerContext(actor.schoolId, actor);
  const audiences = audiencesOf(notice);

  if (!isNoticeVisible(notice, new Date())) {
    // Only the staff who manage notices learn that a draft exists.
    if (!viewer.roles.includes("ADMIN")) missing("Notice");
    return notice;
  }
  if (!canViewNotice(viewer, audiences)) missing("Notice");
  return notice;
}

/* ------------------------------- management ------------------------------- */

function assertWindow(input: { publishAt?: Date | null; expiresAt?: Date | null }) {
  if (input.publishAt && input.expiresAt && input.expiresAt <= input.publishAt) {
    throw new AppError("VALIDATION_ERROR", "Expiry must be after the publish date.", 400);
  }
}

/** A class/section audience must name a real one, or it would never match. */
async function assertAudiences(
  actor: Actor,
  audiences: Array<
    { type: "ALL" } | { type: "ROLE"; role: string } | { type: "CLASS"; classId: string } | { type: "SECTION"; sectionId: string }
  >,
) {
  const classIds = audiences.flatMap((audience) => (audience.type === "CLASS" ? [audience.classId] : []));
  const sectionIds = audiences.flatMap((audience) => (audience.type === "SECTION" ? [audience.sectionId] : []));
  if (classIds.length > 0) {
    const found = await getPrisma().schoolClass.count({ where: { schoolId: actor.schoolId, id: { in: classIds } } });
    if (found !== new Set(classIds).size) throw new AppError("NOT_FOUND", "One of the targeted classes was not found in your school.", 404);
  }
  if (sectionIds.length > 0) {
    const found = await getPrisma().section.count({ where: { schoolId: actor.schoolId, id: { in: sectionIds } } });
    if (found !== new Set(sectionIds).size) throw new AppError("NOT_FOUND", "One of the targeted sections was not found in your school.", 404);
  }
}

export async function create(actor: Actor, input: CreateNotice, request: Request) {
  assertWindow(input);
  await assertAudiences(actor, input.audiences);
  const notice = await getPrisma().notice.create({
    data: {
      schoolId: actor.schoolId,
      title: input.title,
      body: input.body,
      priority: input.priority ?? "NORMAL",
      publishAt: input.publishAt ?? null,
      expiresAt: input.expiresAt ?? null,
      createdById: actor.id,
      status: "DRAFT",
      audiences: {
        create: input.audiences.map((audience) => ({
          schoolId: actor.schoolId,
          type: audience.type,
          role: audience.type === "ROLE" ? audience.role : null,
          classId: audience.type === "CLASS" ? audience.classId : null,
          sectionId: audience.type === "SECTION" ? audience.sectionId : null,
        })),
      },
    },
    include: { audiences: true },
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "NOTICE_CREATED",
    entityType: "NOTICE",
    entityId: notice.id,
    newValue: { title: notice.title, priority: notice.priority, audiences: input.audiences.map(({ type }) => type) },
    request,
  });
  return notice;
}

/** Drafts are editable; a published notice is corrected only by re-publishing. */
export async function update(actor: Actor, id: string, input: UpdateNotice, request: Request) {
  const existing = await repo.getNotice(actor.schoolId, id);
  if (!existing) missing("Notice");
  if (existing.status !== "DRAFT") {
    throw new AppError("VALIDATION_ERROR", "Only a draft notice can be edited.", 400);
  }
  assertWindow({
    publishAt: input.publishAt ?? existing.publishAt,
    expiresAt: input.expiresAt ?? existing.expiresAt,
  });
  if (input.audiences) await assertAudiences(actor, input.audiences);

  const notice = await getPrisma().$transaction(async (tx) => {
    if (input.audiences) {
      await tx.noticeAudience.deleteMany({ where: { noticeId: id } });
      await tx.noticeAudience.createMany({
        data: input.audiences.map((audience) => ({
          schoolId: actor.schoolId,
          noticeId: id,
          type: audience.type,
          role: audience.type === "ROLE" ? audience.role : null,
          classId: audience.type === "CLASS" ? audience.classId : null,
          sectionId: audience.type === "SECTION" ? audience.sectionId : null,
        })),
      });
    }
    return tx.notice.update({
      where: { id },
      data: {
        ...(input.title ? { title: input.title } : {}),
        ...(input.body ? { body: input.body } : {}),
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.publishAt !== undefined ? { publishAt: input.publishAt } : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
      },
      include: { audiences: true },
    });
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "NOTICE_UPDATED",
    entityType: "NOTICE",
    entityId: id,
    oldValue: { title: existing.title, priority: existing.priority },
    newValue: input,
    request,
  });
  return notice;
}

/**
 * Publishing resolves every audience to concrete users and creates their
 * in-app notifications in one pass. Re-publishing is idempotent per user
 * (`skipDuplicates`), so nobody's inbox doubles.
 */
export async function setStatus(actor: Actor, id: string, status: "PUBLISHED" | "ARCHIVED", request: Request) {
  const existing = await repo.getNotice(actor.schoolId, id);
  if (!existing) missing("Notice");
  if (existing.status === status) {
    throw new AppError("VALIDATION_ERROR", `The notice is already ${status}.`, 400);
  }
  if (existing.status === "ARCHIVED") {
    throw new AppError("VALIDATION_ERROR", "An archived notice cannot change status.", 400);
  }
  if (status === "ARCHIVED" && existing.status !== "PUBLISHED") {
    throw new AppError("VALIDATION_ERROR", "Only a published notice can be archived.", 400);
  }

  const notice = await getPrisma().notice.update({
    where: { id },
    data: { status },
    include: { audiences: true },
  });

  let delivered = 0;
  if (status === "PUBLISHED") {
    const userIds = new Set<string>();
    for (const audience of notice.audiences) {
      if (audience.type === "ROLE") {
        if (!audience.role) continue;
        for (const userId of await repo.findUserIdsByRole(actor.schoolId, audience.role)) userIds.add(userId);
        continue;
      }
      for (const userId of await repo.findAudienceUserIds(actor.schoolId, {
        type: audience.type,
        classId: audience.classId,
        sectionId: audience.sectionId,
      })) {
        userIds.add(userId);
      }
    }
    delivered = await repo.createNotifications(actor.schoolId, notice.id, [...userIds]);
  }

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: status === "PUBLISHED" ? "NOTICE_PUBLISHED" : "NOTICE_ARCHIVED",
    entityType: "NOTICE",
    entityId: id,
    oldValue: { status: existing.status },
    newValue: { status, delivered },
    request,
  });
  return { ...notice, delivered };
}

/* ------------------------------ own inbox --------------------------------- */

export async function listNotifications(actor: Actor, query: ListNotifications) {
  const page = await repo.listNotifications(actor.schoolId, actor.id, query);
  return {
    items: page.rows,
    total: page.total,
    page: page.page,
    limit: page.limit,
    unreadCount: page.unreadCount,
  };
}

export async function markRead(actor: Actor, notificationId: string) {
  const notification = await repo.getNotification(actor.schoolId, notificationId, actor.id);
  if (!notification) missing("Notification");
  await repo.markRead(actor.schoolId, notificationId, actor.id);
  return { id: notification.id, read: true };
}

export async function markAllRead(actor: Actor) {
  const result = await repo.markAllRead(actor.schoolId, actor.id);
  return { marked: result.count };
}
