import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  applyLeaveSchema,
  decisionSchema,
  idParamSchema,
  listLeaveQuerySchema,
  recordLeaveSchema,
} from "./leave.schema.js";
import * as leave from "./leave.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await leave.listForAdmin(actor(req), listLeaveQuerySchema.parse(req.query)));
}

export async function getMine(req: Request, res: Response) {
  return success(res, await leave.listMine(actor(req)));
}

export async function postMine(req: Request, res: Response) {
  return success(res, await leave.applySelf(actor(req), applyLeaveSchema.parse(req.body), req), 201);
}

export async function postRecord(req: Request, res: Response) {
  return success(res, await leave.recordFor(actor(req), recordLeaveSchema.parse(req.body), req), 201);
}

export async function postDecision(req: Request, res: Response) {
  return success(res, await leave.decide(actor(req), idParamSchema.parse(req.params).id, decisionSchema.parse(req.body), req));
}

export async function postCancel(req: Request, res: Response) {
  return success(res, await leave.cancel(actor(req), idParamSchema.parse(req.params).id, req));
}
