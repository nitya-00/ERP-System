import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createNoticeSchema,
  idParamSchema,
  listNotificationsQuerySchema,
  listNoticesQuerySchema,
  notificationParamSchema,
  updateNoticeSchema,
} from "./notices.schema.js";
import * as notices from "./notices.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await notices.list(actor(req), listNoticesQuerySchema.parse(req.query)));
}

export async function getNotice(req: Request, res: Response) {
  return success(res, await notices.read(actor(req), idParamSchema.parse(req.params).id));
}

export async function postNotice(req: Request, res: Response) {
  return success(res, await notices.create(actor(req), createNoticeSchema.parse(req.body), req), 201);
}

export async function patchNotice(req: Request, res: Response) {
  return success(
    res,
    await notices.update(actor(req), idParamSchema.parse(req.params).id, updateNoticeSchema.parse(req.body), req),
  );
}

export async function postPublish(req: Request, res: Response) {
  return success(res, await notices.setStatus(actor(req), idParamSchema.parse(req.params).id, "PUBLISHED", req));
}

export async function postArchive(req: Request, res: Response) {
  return success(res, await notices.setStatus(actor(req), idParamSchema.parse(req.params).id, "ARCHIVED", req));
}

export async function getNotifications(req: Request, res: Response) {
  return success(res, await notices.listNotifications(actor(req), listNotificationsQuerySchema.parse(req.query)));
}

export async function postRead(req: Request, res: Response) {
  return success(res, await notices.markRead(actor(req), notificationParamSchema.parse(req.params).notificationId));
}

export async function postReadAll(req: Request, res: Response) {
  return success(res, await notices.markAllRead(actor(req)));
}
