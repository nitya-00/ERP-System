import type { Request, Response } from "express";
import {
  attendanceReportQuerySchema,
  feesReportQuerySchema,
  resultsReportQuerySchema,
  studentsReportQuerySchema,
} from "./reports.schema.js";
import * as reports from "./reports.service.js";

function actor(req: Request) {
  if (!req.user) throw new Error("Authenticated user is required before this controller.");
  return req.user;
}

/** Every report answers as a downloadable CSV rather than a JSON envelope. */
function send(res: Response, report: reports.Report) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${report.filename}"`);
  return res.status(200).send(report.csv);
}

export async function getStudents(req: Request, res: Response) {
  return send(res, await reports.studentsReport(actor(req), studentsReportQuerySchema.parse(req.query)));
}

export async function getAttendance(req: Request, res: Response) {
  return send(res, await reports.attendanceReport(actor(req), attendanceReportQuerySchema.parse(req.query)));
}

export async function getFees(req: Request, res: Response) {
  return send(res, await reports.feesReport(actor(req), feesReportQuerySchema.parse(req.query)));
}

export async function getResults(req: Request, res: Response) {
  return send(res, await reports.resultsReport(actor(req), resultsReportQuerySchema.parse(req.query)));
}
