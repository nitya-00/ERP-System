import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  assignmentIdParamSchema,
  createAssignmentSchema,
  createTeacherSchema,
  idParamSchema,
  listTeachersQuerySchema,
  teacherLoginSchema,
  updateAssignmentSchema,
  updateTeacherSchema,
} from "./teachers.schema.js";
import * as teachers from "./teachers.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await teachers.listTeachers(actor(req), listTeachersQuerySchema.parse(req.query)));
}

export async function getTeacher(req: Request, res: Response) {
  return success(res, await teachers.readTeacher(actor(req), idParamSchema.parse(req.params).id));
}

export async function getMe(req: Request, res: Response) {
  return success(res, await teachers.readMyTeacher(actor(req)));
}

export async function postTeacher(req: Request, res: Response) {
  return success(res, await teachers.createTeacher(actor(req), createTeacherSchema.parse(req.body), req), 201);
}

export async function patchTeacher(req: Request, res: Response) {
  return success(res, await teachers.updateTeacher(actor(req), idParamSchema.parse(req.params).id, updateTeacherSchema.parse(req.body), req));
}

export async function postTeacherLogin(req: Request, res: Response) {
  return success(res, await teachers.provisionTeacherLogin(actor(req), idParamSchema.parse(req.params).id, teacherLoginSchema.parse(req.body ?? {}), req), 201);
}

export async function postAssignment(req: Request, res: Response) {
  return success(res, await teachers.createAssignment(actor(req), idParamSchema.parse(req.params).id, createAssignmentSchema.parse(req.body), req), 201);
}

export async function patchAssignment(req: Request, res: Response) {
  return success(
    res,
    await teachers.updateAssignment(actor(req), assignmentIdParamSchema.parse(req.params).assignmentId, updateAssignmentSchema.parse(req.body), req),
  );
}
