import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import { createStaffSchema, idParamSchema, listStaffQuerySchema, updateStaffSchema } from "./staff.schema.js";
import * as staff from "./staff.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await staff.listStaff(actor(req), listStaffQuerySchema.parse(req.query)));
}

export async function getStaff(req: Request, res: Response) {
  return success(res, await staff.readStaff(actor(req), idParamSchema.parse(req.params).id));
}

export async function postStaff(req: Request, res: Response) {
  return success(res, await staff.createStaff(actor(req), createStaffSchema.parse(req.body), req), 201);
}

export async function patchStaff(req: Request, res: Response) {
  return success(res, await staff.updateStaff(actor(req), idParamSchema.parse(req.params).id, updateStaffSchema.parse(req.body), req));
}
