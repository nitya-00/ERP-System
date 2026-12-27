import type { Request, Response } from "express";
import { success } from "../../common/utils/api-response.js";
import {
  createExamSchema,
  createSheetSchema,
  idParamSchema,
  listExamsQuerySchema,
  listSheetsQuerySchema,
  saveMarksSchema,
  sheetParamSchema,
  transitionSheetSchema,
  updateExamSchema,
  upsertGradeScaleSchema,
} from "./exams.schema.js";
import * as exams from "./exams.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

export async function getList(req: Request, res: Response) {
  return success(res, await exams.list(actor(req), listExamsQuerySchema.parse(req.query)));
}

export async function getExam(req: Request, res: Response) {
  return success(res, await exams.read(actor(req), idParamSchema.parse(req.params).id));
}

export async function postExam(req: Request, res: Response) {
  return success(res, await exams.create(actor(req), createExamSchema.parse(req.body), req), 201);
}

export async function patchExam(req: Request, res: Response) {
  return success(res, await exams.update(actor(req), idParamSchema.parse(req.params).id, updateExamSchema.parse(req.body), req));
}

export async function getSheets(req: Request, res: Response) {
  return success(res, await exams.listSheets(actor(req), idParamSchema.parse(req.params).id, listSheetsQuerySchema.parse(req.query)));
}

export async function postSheet(req: Request, res: Response) {
  return success(res, await exams.addSheet(actor(req), idParamSchema.parse(req.params).id, createSheetSchema.parse(req.body), req), 201);
}

export async function getSheet(req: Request, res: Response) {
  return success(res, await exams.readSheet(actor(req), sheetParamSchema.parse(req.params).sheetId));
}

export async function putMarks(req: Request, res: Response) {
  return success(
    res,
    await exams.saveMarks(actor(req), sheetParamSchema.parse(req.params).sheetId, saveMarksSchema.parse(req.body), req),
  );
}

export async function postTransition(req: Request, res: Response) {
  return success(
    res,
    await exams.transition(actor(req), sheetParamSchema.parse(req.params).sheetId, transitionSheetSchema.parse(req.body), req),
  );
}

export async function getChildResults(req: Request, res: Response) {
  return success(res, await exams.listChildResults(actor(req)));
}

export async function getGradeScale(req: Request, res: Response) {
  return success(res, await exams.getGradeScale(actor(req)));
}

export async function putGradeScale(req: Request, res: Response) {
  return success(res, await exams.replaceGradeScale(actor(req), upsertGradeScaleSchema.parse(req.body), req));
}

export async function deleteGradeScale(req: Request, res: Response) {
  return success(res, await exams.resetGradeScale(actor(req), req));
}
