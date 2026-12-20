/**
 * Invoice maths kept pure so money rules can be tested without a database.
 * Nothing here is ever stored: an invoice's state is always derived from its
 * items and payments, so it cannot drift from what was actually paid.
 */
export type InvoiceState = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE";

export type InvoiceAmounts = {
  /** Sum of the invoice's labelled items. */
  total: number;
  /** Sum of recorded payments. */
  paid: number;
  dueDate: Date;
};

/** total - paid, floored at zero so rounding never invents money owed back. */
export function balanceDue(amounts: InvoiceAmounts): number {
  return Math.max(0, Math.round((amounts.total - amounts.paid) * 100) / 100);
}

export function invoiceState(amounts: InvoiceAmounts, now: Date = new Date()): InvoiceState {
  const balance = balanceDue(amounts);
  if (balance <= 0) return "PAID";
  if (amounts.dueDate.getTime() < startOfDay(now).getTime()) return "OVERDUE";
  if (amounts.paid > 0) return "PARTIALLY_PAID";
  return "UNPAID";
}

function startOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * A payment must be positive and cannot exceed what is still owed — the desk
 * can take installments, but never an overpayment.
 */
export function canRecordPayment(amounts: InvoiceAmounts, amount: number): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: "A payment must be greater than zero." };
  }
  const balance = balanceDue(amounts);
  if (balance <= 0) {
    return { ok: false, reason: "This invoice is already fully paid." };
  }
  if (Math.round(amount * 100) > Math.round(balance * 100)) {
    return { ok: false, reason: `Payment exceeds the balance due (${balance.toFixed(2)}).` };
  }
  return { ok: true };
}

export type FeeViewer = {
  roles: string[];
  /** Students this viewer may see invoices for; parents only their linked children. */
  linkedStudentIds: string[];
};

/** Reading an invoice follows the same rule as reading a student record. */
export function canViewInvoice(viewer: FeeViewer, studentId: string): boolean {
  if (viewer.roles.includes("ADMIN")) return true;
  return viewer.linkedStudentIds.includes(studentId);
}
