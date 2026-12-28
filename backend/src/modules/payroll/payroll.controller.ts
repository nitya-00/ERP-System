import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  idParamSchema,
  payslipUpdateSchema,
  runCreateSchema,
  runTransitionSchema,
  structureQuerySchema,
  structureSchema,
  structureUpdateSchema,
} from "./payroll.schema.js";
import * as payroll from "./payroll.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getStructures(req: Request, res: Response) {
  return success(res, await payroll.listStructures(actor(req), structureQuerySchema.parse(req.query)));
}

export async function postStructure(req: Request, res: Response) {
  return success(res, await payroll.createStructure(actor(req), structureSchema.parse(req.body), req), 201);
}

export async function patchStructure(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  return success(res, await payroll.updateStructure(actor(req), id, structureUpdateSchema.parse(req.body), req));
}

export async function getRuns(req: Request, res: Response) {
  return success(res, await payroll.listRuns(actor(req)));
}

export async function postRun(req: Request, res: Response) {
  return success(res, await payroll.createRun(actor(req), runCreateSchema.parse(req.body), req), 201);
}

export async function getRun(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  return success(res, await payroll.getRun(actor(req), id));
}

export async function patchRun(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  return success(res, await payroll.transitionRun(actor(req), id, runTransitionSchema.parse(req.body), req));
}

export async function postRegenerate(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  return success(res, await payroll.regenerateRun(actor(req), id, req));
}

export async function patchPayslip(req: Request, res: Response) {
  const { id } = idParamSchema.parse(req.params);
  return success(res, await payroll.updatePayslip(actor(req), id, payslipUpdateSchema.parse(req.body), req));
}
