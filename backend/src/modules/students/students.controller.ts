import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createEnrollmentSchema,
  createStudentSchema,
  guardianIdParamSchema,
  idParamSchema,
  listStudentsQuerySchema,
  promoteSchema,
  updateStudentSchema,
} from "./students.schema.js";
import { linkGuardianSchema } from "../guardians/guardians.schema.js";
import * as students from "./students.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await students.list(actor(req), listStudentsQuerySchema.parse(req.query)));
}

export async function getStudent(req: Request, res: Response) {
  return success(res, await students.read(actor(req), idParamSchema.parse(req.params).id));
}

export async function postStudent(req: Request, res: Response) {
  return success(res, await students.create(actor(req), createStudentSchema.parse(req.body), req), 201);
}

export async function patchStudent(req: Request, res: Response) {
  return success(res, await students.update(actor(req), idParamSchema.parse(req.params).id, updateStudentSchema.parse(req.body), req));
}

export async function postEnrollment(req: Request, res: Response) {
  return success(res, await students.addEnrollment(actor(req), idParamSchema.parse(req.params).id, createEnrollmentSchema.parse(req.body), req), 201);
}

export async function postPromotion(req: Request, res: Response) {
  return success(res, await students.promote(actor(req), promoteSchema.parse(req.body), req), 201);
}

export async function postGuardianLink(req: Request, res: Response) {
  return success(res, await students.linkGuardian(actor(req), idParamSchema.parse(req.params).id, linkGuardianSchema.parse(req.body), req), 201);
}

export async function deleteGuardianLink(req: Request, res: Response) {
  const params = idParamSchema.merge(guardianIdParamSchema).parse(req.params);
  return success(res, await students.unlinkGuardian(actor(req), params.id, params.guardianId, req));
}

export async function getChildren(req: Request, res: Response) {
  return success(res, await students.listChildren(actor(req)));
}
