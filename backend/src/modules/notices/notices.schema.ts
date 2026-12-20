import { NoticeAudienceType, NoticePriority, NoticeStatus } from "@prisma/client";
import { z } from "zod";
import { id, named, optionalText } from "../../common/validators/primitives.js";

const audienceSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("ALL") }),
    z.object({ type: z.literal("ROLE"), role: z.enum(["ADMIN", "TEACHER", "PARENT"]) }),
    z.object({ type: z.literal("CLASS"), classId: id }),
    z.object({ type: z.literal("SECTION"), sectionId: id }),
  ])
  .refine((value) => value.type !== "ROLE" || value.role.length > 0, {
    message: "A role audience needs a role.",
    path: ["role"],
  });

export const createNoticeSchema = z.object({
  title: named(120),
  body: named(5000),
  priority: z.nativeEnum(NoticePriority).optional(),
  publishAt: z.coerce.date().nullish(),
  expiresAt: z.coerce.date().nullish(),
  audiences: z.array(audienceSchema).min(1, "A notice needs at least one audience.").max(20),
});

export const updateNoticeSchema = z
  .object({
    title: named(120),
    body: named(5000),
    priority: z.nativeEnum(NoticePriority),
    publishAt: z.coerce.date().nullish(),
    expiresAt: z.coerce.date().nullish(),
    audiences: z.array(audienceSchema).min(1).max(20),
  })
  .partial()
  .refine((value) => !(value.publishAt && value.expiresAt && value.expiresAt <= value.publishAt), {
    message: "Expiry must be after the publish date.",
    path: ["expiresAt"],
  });

export const publishNoticeSchema = z.object({
  status: z.nativeEnum(NoticeStatus),
});

export const listNoticesQuerySchema = z.object({
  status: z.nativeEnum(NoticeStatus).optional(),
  priority: z.nativeEnum(NoticePriority).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listNotificationsQuerySchema = z.object({
  unread: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const idParamSchema = z.object({ id });
export const notificationParamSchema = z.object({ notificationId: id });

export { NoticeAudienceType };
