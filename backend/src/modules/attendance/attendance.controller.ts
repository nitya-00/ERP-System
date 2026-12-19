import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  idParamSchema,
  rosterQuerySchema,
  saveSessionSchema,
  sessionQuerySchema,
  updateSessionSchema,
} from "./attendance.schema.js";
import * as attendance from "./attendance.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function postSession(req: Request, res: Response) {
  return success(res, await attendance.saveSession(actor(req), saveSessionSchema.parse(req.body), req), 201);
}

export async function patchSession(req: Request, res: Response) {
  return success(
    res,
    await attendance.updateSession(actor(req), idParamSchema.parse(req.params).id, updateSessionSchema.parse(req.body), req),
  );
}

export async function getSession(req: Request, res: Response) {
  return success(res, await attendance.readSession(actor(req), idParamSchema.parse(req.params).id));
}

export async function getList(req: Request, res: Response) {
  return success(res, await attendance.list(actor(req), sessionQuerySchema.parse(req.query)));
}

export async function getRoster(req: Request, res: Response) {
  return success(res, await attendance.roster(actor(req), rosterQuerySchema.parse(req.query)));
}

export async function getChildren(req: Request, res: Response) {
  return success(res, await attendance.listChildrenAttendance(actor(req)));
}
