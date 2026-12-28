import { LeaveKind, LeaveStatus } from "@prisma/client";
import { z } from "zod";

const id = z.string().cuid();

const leaveRange = {
  kind: z.nativeEnum(LeaveKind),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  reason: z
    .string()
    .trim()
    .min(3, "Give a short reason for the leave.")
    .max(1000)
    .optional()
    .nullable(),
};

const dateOrder = {
  message: "End date cannot be before the start date.",
  path: ["endDate"],
};

/** Teacher self-service: the applicant is derived from the session, never posted. */
export const applyLeaveSchema = z.object(leaveRange).refine((r) => r.endDate >= r.startDate, dateOrder);

/** Admin records leave for a teacher or a staff member — exactly one target. */
export const recordLeaveSchema = z
  .object({ ...leaveRange, teacherId: id.optional(), staffId: id.optional(), status: z.enum(["PENDING", "APPROVED"]).optional() })
  .refine((r) => (r.teacherId ? 1 : 0) + (r.staffId ? 1 : 0) === 1, {
    message: "Pick exactly one teacher or staff member.",
    path: ["teacherId"],
  })
  .refine((r) => r.endDate >= r.startDate, dateOrder);

export const decisionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(500).optional().nullable(),
});

export const listLeaveQuerySchema = z.object({
  status: z.nativeEnum(LeaveStatus).optional(),
  kind: z.nativeEnum(LeaveKind).optional(),
  q: z.string().trim().max(100).optional(),
});

export const idParamSchema = z.object({ id });
