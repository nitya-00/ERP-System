import { PaymentMethod } from "@prisma/client";
import { z } from "zod";
import { emptyToNull, id, named, optionalText } from "../../common/validators/primitives.js";

const feeItemSchema = z.object({
  label: named(80),
  amount: z.coerce.number().min(0).max(10_000_000),
});

export const createStructureSchema = z.object({
  academicYearId: id,
  classId: id,
  name: named(80),
  items: z.array(feeItemSchema).min(1, "A structure needs at least one fee item.").max(50),
});

export const updateStructureSchema = z
  .object({
    name: named(80),
    status: z.enum(["ACTIVE", "INACTIVE"]),
    items: z.array(feeItemSchema).min(1).max(50),
  })
  .partial();

/** Generating invoices copies the structure's amounts into invoice items. */
export const generateInvoicesSchema = z.object({
  dueDate: z.coerce.date(),
  /** Limit generation to one section; omit for every section of the class. */
  sectionId: id.optional(),
  note: optionalText(300),
});

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.nativeEnum(PaymentMethod),
  transactionRef: optionalText(100),
  receiptNumber: named(40).optional(),
  note: optionalText(300),
});

export const listInvoicesQuerySchema = z.object({
  studentId: id.optional(),
  academicYearId: id.optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listStructuresQuerySchema = z.object({
  academicYearId: id.optional(),
  classId: id.optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const idParamSchema = z.object({ id });
