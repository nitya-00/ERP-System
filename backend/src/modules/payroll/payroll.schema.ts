import { PayrollRunStatus, RecordStatus } from "@prisma/client";
import { z } from "zod";

const id = z.string().cuid();

/** Rupees with paise, bounded so a typo can't mint a fortune. */
const money = z.coerce.number().finite().min(0).max(10_000_000);
const positiveMoney = money.refine((v) => v > 0, "Amount must be greater than zero.");

/** One structure targets exactly one person — applicant link like leave. */
export const structureSchema = z
  .object({
    teacherId: id.optional(),
    staffId: id.optional(),
    base: positiveMoney,
    allowances: money.optional(),
    status: z.nativeEnum(RecordStatus).optional(),
  })
  .refine((r) => (r.teacherId ? 1 : 0) + (r.staffId ? 1 : 0) === 1, {
    message: "Pick exactly one teacher or staff member.",
    path: ["teacherId"],
  });

/** Updates never move the person link — only money and status change. */
export const structureUpdateSchema = z
  .object({
    base: positiveMoney.optional(),
    allowances: money.optional(),
    status: z.nativeEnum(RecordStatus).optional(),
  })
  .refine((r) => Object.keys(r).length > 0, { message: "Nothing to update." });

export const structureQuerySchema = z.object({
  status: z.nativeEnum(RecordStatus).optional(),
  q: z.string().trim().max(100).optional(),
});

export const runCreateSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  note: z.string().trim().max(200).optional().nullable(),
});

/** Forward-only lifecycle: DRAFT→POSTED→PAID. */
export const runTransitionSchema = z.object({
  status: z.enum(["POSTED", "PAID"]),
});

export const payslipUpdateSchema = z.object({
  otherDeduction: money,
});

export const idParamSchema = z.object({ id });

export type StructureInput = z.infer<typeof structureSchema>;
export type StructureUpdate = z.infer<typeof structureUpdateSchema>;
export type RunCreate = z.infer<typeof runCreateSchema>;
export type RunTransition = z.infer<typeof runTransitionSchema>;
export type PayslipUpdate = z.infer<typeof payslipUpdateSchema>;
