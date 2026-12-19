import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createGuardianSchema,
  guardianLoginSchema,
  guardianQuerySchema,
  idParamSchema,
  updateGuardianSchema,
} from "./guardians.schema.js";
import * as guardians from "./guardians.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await guardians.list(actor(req), guardianQuerySchema.parse(req.query)));
}

export async function postGuardian(req: Request, res: Response) {
  return success(res, await guardians.create(actor(req), createGuardianSchema.parse(req.body), req), 201);
}

export async function patchGuardian(req: Request, res: Response) {
  return success(res, await guardians.update(actor(req), idParamSchema.parse(req.params).id, updateGuardianSchema.parse(req.body), req));
}

export async function postGuardianLogin(req: Request, res: Response) {
  return success(
    res,
    await guardians.provisionLogin(actor(req), idParamSchema.parse(req.params).id, guardianLoginSchema.parse(req.body ?? {}), req),
    201,
  );
}
