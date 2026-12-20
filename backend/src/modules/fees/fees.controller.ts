import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createStructureSchema,
  generateInvoicesSchema,
  idParamSchema,
  listInvoicesQuerySchema,
  listStructuresQuerySchema,
  recordPaymentSchema,
  updateStructureSchema,
} from "./fees.schema.js";
import * as fees from "./fees.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getStructures(req: Request, res: Response) {
  return success(res, await fees.listStructures(actor(req), listStructuresQuerySchema.parse(req.query)));
}

export async function getStructure(req: Request, res: Response) {
  return success(res, await fees.readStructure(actor(req), idParamSchema.parse(req.params).id));
}

export async function postStructure(req: Request, res: Response) {
  return success(res, await fees.createStructure(actor(req), createStructureSchema.parse(req.body), req), 201);
}

export async function patchStructure(req: Request, res: Response) {
  return success(
    res,
    await fees.updateStructure(actor(req), idParamSchema.parse(req.params).id, updateStructureSchema.parse(req.body), req),
  );
}

export async function postGenerate(req: Request, res: Response) {
  return success(
    res,
    await fees.generateInvoices(actor(req), idParamSchema.parse(req.params).id, generateInvoicesSchema.parse(req.body), req),
    201,
  );
}

export async function getInvoices(req: Request, res: Response) {
  return success(res, await fees.list(actor(req), listInvoicesQuerySchema.parse(req.query)));
}

export async function getInvoice(req: Request, res: Response) {
  return success(res, await fees.read(actor(req), idParamSchema.parse(req.params).id));
}

export async function postPayment(req: Request, res: Response) {
  return success(
    res,
    await fees.recordPayment(actor(req), idParamSchema.parse(req.params).id, recordPaymentSchema.parse(req.body), req),
    201,
  );
}

export async function getChildFees(req: Request, res: Response) {
  return success(res, await fees.listChildFees(actor(req)));
}
