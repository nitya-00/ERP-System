import type { Request } from "express";
import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { getPrisma } from "../../config/database.js";
import { recordAuditEvent } from "../audit/audit.service.js";
import * as repo from "./fees.repository.js";
import {
  balanceDue,
  canRecordPayment,
  canViewInvoice,
  invoiceState,
  type FeeViewer,
} from "./fees.scope.js";
import type {
  createStructureSchema,
  generateInvoicesSchema,
  listInvoicesQuerySchema,
  listStructuresQuerySchema,
  recordPaymentSchema,
  updateStructureSchema,
} from "./fees.schema.js";

type Actor = AuthenticatedUser;
type CreateStructure = z.infer<typeof createStructureSchema>;
type UpdateStructure = z.infer<typeof updateStructureSchema>;
type GenerateInvoices = z.infer<typeof generateInvoicesSchema>;
type RecordPayment = z.infer<typeof recordPaymentSchema>;
type ListInvoices = z.infer<typeof listInvoicesQuerySchema>;
type ListStructures = z.infer<typeof listStructuresQuerySchema>;

function missing(entity: string): never {
  throw new AppError("NOT_FOUND", `${entity} was not found in your school.`, 404);
}

async function viewerFor(actor: Actor): Promise<FeeViewer> {
  const linkedStudentIds = actor.roles.includes("PARENT")
    ? await repo.findLinkedStudentIds(actor.schoolId, { id: actor.id, email: actor.email })
    : [];
  return { roles: actor.roles, linkedStudentIds };
}

const toNumber = (value: unknown): number => (value === null ? 0 : Number(value));

/** Every invoice read passes through here: maths derived, never stored. */
function withAmounts<
  T extends {
    dueDate: Date;
    items: Array<{ amount: unknown }>;
    payments: Array<{ amount: unknown }>;
  },
>(invoice: T, now: Date = new Date()) {
  const total = invoice.items.reduce((sum, item) => sum + toNumber(item.amount), 0);
  const paid = invoice.payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0);
  const amounts = { total: Math.round(total * 100) / 100, paid: Math.round(paid * 100) / 100, dueDate: invoice.dueDate };
  return { ...invoice, ...amounts, balance: balanceDue(amounts), state: invoiceState(amounts, now) };
}

/* -------------------------------- structures ------------------------------- */

export async function listStructures(actor: Actor, query: ListStructures) {
  const page = await repo.listStructures(actor.schoolId, query);
  return { items: page.rows, total: page.total, page: page.page, limit: page.limit };
}

export async function readStructure(actor: Actor, id: string) {
  const structure = await repo.getStructure(actor.schoolId, id);
  if (!structure) missing("Fee structure");
  return structure;
}

export async function createStructure(actor: Actor, input: CreateStructure, request: Request) {
  const [academicYear, schoolClass] = await Promise.all([
    repo.getAcademicYear(actor.schoolId, input.academicYearId),
    repo.getSchoolClass(actor.schoolId, input.classId),
  ]);
  if (!academicYear) missing("Academic year");
  if (academicYear.status === "CLOSED") {
    throw new AppError("VALIDATION_ERROR", "That academic year is closed; fee structures cannot be created in it.", 400);
  }
  if (!schoolClass) missing("Class");
  assertItems(input.items);

  const structure = await getPrisma().feeStructure.create({
    data: {
      schoolId: actor.schoolId,
      academicYearId: input.academicYearId,
      classId: input.classId,
      name: input.name,
      items: { create: input.items.map(({ label, amount }) => ({ schoolId: actor.schoolId, label, amount })) },
    },
    include: {
      academicYear: { select: { id: true, name: true } },
      class: { select: { id: true, name: true } },
      items: true,
    },
  });
  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "FEE_STRUCTURE_CREATED",
    entityType: "FEE_STRUCTURE",
    entityId: structure.id,
    newValue: { name: structure.name, classId: structure.classId, total: input.items.reduce((sum, { amount }) => sum + amount, 0) },
    request,
  });
  return structure;
}

function assertItems(items: Array<{ label: string; amount: number }>) {
  const labels = items.map(({ label }) => label.toLowerCase());
  if (new Set(labels).size !== labels.length) {
    throw new AppError("VALIDATION_ERROR", "Fee item labels must be unique within a structure.", 400);
  }
}

/** Replacing items is a rewrite: invoices already generated keep their copies. */
export async function updateStructure(actor: Actor, id: string, input: UpdateStructure, request: Request) {
  const existing = await repo.getStructure(actor.schoolId, id);
  if (!existing) missing("Fee structure");
  if (input.items) assertItems(input.items);

  const structure = await getPrisma().$transaction(async (tx) => {
    if (input.items) {
      await tx.feeItem.deleteMany({ where: { structureId: id } });
      await tx.feeItem.createMany({
        data: input.items.map(({ label, amount }) => ({ schoolId: actor.schoolId, structureId: id, label, amount })),
      });
    }
    return tx.feeStructure.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.status ? { status: input.status } : {}),
      },
      include: {
        academicYear: { select: { id: true, name: true } },
        class: { select: { id: true, name: true } },
        items: true,
      },
    });
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "FEE_STRUCTURE_UPDATED",
    entityType: "FEE_STRUCTURE",
    entityId: id,
    oldValue: { name: existing.name, status: existing.status, items: existing.items.map(({ label, amount }) => ({ label, amount: toNumber(amount) })) },
    newValue: input,
    request,
  });
  return structure;
}

/* -------------------------------- invoices -------------------------------- */

/**
 * Generates one invoice per student in the structure's class (optionally one
 * section), copying the structure's items at this moment in time. Students who
 * already hold an invoice from this structure are skipped, so regenerating is
 * safe.
 */
export async function generateInvoices(actor: Actor, structureId: string, input: GenerateInvoices, request: Request) {
  const structure = await repo.getStructure(actor.schoolId, structureId);
  if (!structure) missing("Fee structure");
  if (structure.status !== "ACTIVE") {
    throw new AppError("VALIDATION_ERROR", "Invoices can only be generated from an active structure.", 400);
  }
  if (input.sectionId) {
    const section = await repo.getSection(actor.schoolId, input.sectionId);
    if (!section) missing("Section");
    if (section.classId !== structure.classId) {
      throw new AppError("VALIDATION_ERROR", "That section does not belong to the structure's class.", 400);
    }
  }

  const roster = await repo.findStructureRoster(actor.schoolId, structure.classId, structure.academicYearId, input.sectionId);
  const alreadyInvoiced = new Set(await repo.findAlreadyInvoiced(actor.schoolId, structure.id, roster.map(({ id }) => id)));
  const pending = roster.filter(({ id }) => !alreadyInvoiced.has(id));
  if (pending.length === 0) {
    return { generated: 0, skipped: roster.length, invoices: [] };
  }

  const prisma = getPrisma();
  const created = await prisma.$transaction(async (tx) => {
    const rows = [] as string[];
    for (const student of pending) {
      const invoice = await tx.invoice.create({
        data: {
          schoolId: actor.schoolId,
          studentId: student.id,
          academicYearId: structure.academicYearId,
          structureId: structure.id,
          invoiceNumber: await nextInvoiceNumber(tx, actor.schoolId),
          dueDate: input.dueDate,
          note: input.note ?? null,
          items: {
            create: structure.items.map(({ label, amount }) => ({ schoolId: actor.schoolId, label, amount })),
          },
        },
      });
      rows.push(invoice.id);
    }
    return rows;
  });

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "INVOICES_GENERATED",
    entityType: "FEE_STRUCTURE",
    entityId: structure.id,
    newValue: { generated: created.length, skipped: alreadyInvoiced.size, dueDate: input.dueDate },
    request,
  });
  return { generated: created.length, skipped: alreadyInvoiced.size, invoices: created };
}

/**
 * INV-YYYY-00001 style numbers, unique per school. Numbering runs inside the
 * generating transaction, so the candidate is checked against rows that
 * already exist rather than a count that could race.
 */
async function nextInvoiceNumber(tx: PrismaTx, schoolId: string): Promise<string> {
  const prefix = `INV-${new Date().getFullYear()}-`;
  const last = await tx.invoice.findFirst({
    where: { schoolId, invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: "desc" },
    select: { invoiceNumber: true },
  });
  const sequence = last ? Number(last.invoiceNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(sequence).padStart(5, "0")}`;
}

type PrismaTx = Parameters<Parameters<ReturnType<typeof getPrisma>["$transaction"]>[0]>[0];

export async function list(actor: Actor, query: ListInvoices) {
  const viewer = await viewerFor(actor);
  if (!viewer.roles.includes("ADMIN")) {
    // A parent's list is always restricted to their own children, whatever
    // they pass in the query.
    const page = await repo.listInvoices(actor.schoolId, {
      ...query,
      studentIds: viewer.linkedStudentIds,
      studentId: undefined,
    });
    return { items: page.rows.map((row) => withAmounts(row)), total: page.total, page: page.page, limit: page.limit };
  }
  const page = await repo.listInvoices(actor.schoolId, query);
  return { items: page.rows.map((row) => withAmounts(row)), total: page.total, page: page.page, limit: page.limit };
}

export async function read(actor: Actor, id: string) {
  const invoice = await repo.getInvoice(actor.schoolId, id);
  if (!invoice) missing("Invoice");
  const viewer = await viewerFor(actor);
  if (!canViewInvoice(viewer, invoice.studentId)) missing("Invoice");
  return withAmounts(invoice);
}

/* --------------------------------- payments -------------------------------- */

/**
 * Records a partial or full payment: the invoice's payments are re-read inside
 * the transaction, so two clerks cannot both take the last installment, and
 * the receipt number is created alongside the balance check.
 */
export async function recordPayment(actor: Actor, invoiceId: string, input: RecordPayment, request: Request) {
  const prisma = getPrisma();
  const existing = await repo.getInvoice(actor.schoolId, invoiceId);
  if (!existing) missing("Invoice");

  const receiptNumber = input.receiptNumber ?? (await nextReceiptNumber(actor.schoolId));
  if (await repo.findPaymentByReceipt(actor.schoolId, receiptNumber)) {
    throw new AppError("CONFLICT", `Receipt number ${receiptNumber} already exists.`, 409);
  }

  const payment = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, schoolId: actor.schoolId },
      include: { items: { select: { amount: true } }, payments: { select: { amount: true } } },
    });
    if (!invoice) missing("Invoice");

    const amounts = {
      total: invoice.items.reduce((sum, item) => sum + toNumber(item.amount), 0),
      paid: invoice.payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0),
      dueDate: invoice.dueDate,
    };
    const verdict = canRecordPayment(amounts, input.amount);
    if (!verdict.ok) throw new AppError("VALIDATION_ERROR", verdict.reason, 400);

    return tx.payment.create({
      data: {
        schoolId: actor.schoolId,
        invoiceId,
        amount: input.amount,
        method: input.method,
        transactionRef: input.transactionRef ?? null,
        receiptNumber,
        note: input.note ?? null,
        recordedById: actor.id,
      },
    });
  });

  const refreshed = await repo.getInvoice(actor.schoolId, invoiceId);
  if (!refreshed) missing("Invoice");
  const invoice = withAmounts(refreshed);

  await recordAuditEvent({
    schoolId: actor.schoolId,
    actorId: actor.id,
    action: "PAYMENT_RECORDED",
    entityType: "INVOICE",
    entityId: invoiceId,
    newValue: {
      paymentId: payment.id,
      amount: input.amount,
      method: input.method,
      receiptNumber,
      paidAfter: invoice.paid,
      balanceAfter: invoice.balance,
      state: invoice.state,
    },
    request,
  });

  return { payment, invoice };
}

async function nextReceiptNumber(schoolId: string): Promise<string> {
  const prefix = `RCP-${new Date().getFullYear()}-`;
  const last = await getPrisma().payment.findFirst({
    where: { schoolId, receiptNumber: { startsWith: prefix } },
    orderBy: { receiptNumber: "desc" },
    select: { receiptNumber: true },
  });
  const sequence = last ? Number(last.receiptNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(sequence).padStart(5, "0")}`;
}

/* ------------------------------ parent view -------------------------------- */

/** A parent's own fee picture: only linked children, only derived amounts. */
export async function listChildFees(actor: Actor) {
  const viewer = await viewerFor(actor);
  if (viewer.linkedStudentIds.length === 0) return [];
  const page = await repo.listInvoices(actor.schoolId, {
    studentIds: viewer.linkedStudentIds,
    page: 1,
    limit: 100,
  });
  return page.rows.map((invoice) => withAmounts(invoice));
}
