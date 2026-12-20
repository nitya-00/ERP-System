import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createApplicationSchema,
  enrolSchema,
  idParamSchema,
  listApplicationsQuerySchema,
  transitionSchema,
  updateApplicationSchema,
} from "./admissions.schema.js";
import * as admissions from "./admissions.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await admissions.list(actor(req), listApplicationsQuerySchema.parse(req.query)));
}

export async function getApplication(req: Request, res: Response) {
  return success(res, await admissions.read(actor(req), idParamSchema.parse(req.params).id));
}

export async function postApplication(req: Request, res: Response) {
  return success(res, await admissions.create(actor(req), createApplicationSchema.parse(req.body), req), 201);
}

export async function patchApplication(req: Request, res: Response) {
  return success(
    res,
    await admissions.update(actor(req), idParamSchema.parse(req.params).id, updateApplicationSchema.parse(req.body), req),
  );
}

export async function postTransition(req: Request, res: Response) {
  return success(
    res,
    await admissions.transition(actor(req), idParamSchema.parse(req.params).id, transitionSchema.parse(req.body), req),
  );
}

export async function postEnrol(req: Request, res: Response) {
  return success(res, await admissions.enrol(actor(req), idParamSchema.parse(req.params).id, enrolSchema.parse(req.body), req), 201);
}
