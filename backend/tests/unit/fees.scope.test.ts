import { describe, expect, it } from "vitest";
import {
  balanceDue,
  canRecordPayment,
  canViewInvoice,
  invoiceState,
  type FeeViewer,
} from "../../src/modules/fees/fees.scope.js";

const due = new Date("2026-12-31T00:00:00.000Z");
const pastDue = new Date("2026-01-01T00:00:00.000Z");
const today = new Date("2026-12-20T10:00:00.000Z");

const invoice = (total: number, paid: number, dueDate: Date = due) => ({ total, paid, dueDate });

describe("invoice balance and state", () => {
  it("derives the balance from items minus payments", () => {
    expect(balanceDue(invoice(5000, 0))).toBe(5000);
    expect(balanceDue(invoice(5000, 1500))).toBe(3500);
    expect(balanceDue(invoice(5000, 5000))).toBe(0);
  });

  it("never returns money owed back when a payment rounds above the total", () => {
    expect(balanceDue(invoice(100, 100.5))).toBe(0);
  });

  it("states unpaid, partial, paid and overdue from the amounts alone", () => {
    expect(invoiceState(invoice(5000, 0), today)).toBe("UNPAID");
    expect(invoiceState(invoice(5000, 1500), today)).toBe("PARTIALLY_PAID");
    expect(invoiceState(invoice(5000, 5000), today)).toBe("PAID");
    // Past the due date with money outstanding — even a partial payment.
    expect(invoiceState(invoice(5000, 0, pastDue), today)).toBe("OVERDUE");
    expect(invoiceState(invoice(5000, 1500, pastDue), today)).toBe("OVERDUE");
    // A fully paid invoice is never overdue, however old.
    expect(invoiceState(invoice(5000, 5000, pastDue), today)).toBe("PAID");
  });

  it("treats the due date itself as not yet overdue", () => {
    expect(invoiceState(invoice(5000, 0), new Date("2026-12-31T12:00:00.000Z"))).toBe("UNPAID");
  });
});

describe("payment rules", () => {
  it("accepts a partial payment up to the balance", () => {
    expect(canRecordPayment(invoice(5000, 0), 1500)).toEqual({ ok: true });
    expect(canRecordPayment(invoice(5000, 0), 5000)).toEqual({ ok: true });
    expect(canRecordPayment(invoice(5000, 4000), 1000)).toEqual({ ok: true });
  });

  it("refuses zero, negative, and non-finite amounts", () => {
    expect(canRecordPayment(invoice(5000, 0), 0)).toEqual({ ok: false, reason: "A payment must be greater than zero." });
    expect(canRecordPayment(invoice(5000, 0), -100).ok).toBe(false);
    expect(canRecordPayment(invoice(5000, 0), Number.NaN).ok).toBe(false);
  });

  it("refuses overpayment and payment on a settled invoice", () => {
    const over = canRecordPayment(invoice(5000, 4900), 200);
    expect(over).toEqual({ ok: false, reason: "Payment exceeds the balance due (100.00)." });
    expect(canRecordPayment(invoice(5000, 5000), 100)).toEqual({
      ok: false,
      reason: "This invoice is already fully paid.",
    });
  });
});

describe("fee visibility", () => {
  const admin: FeeViewer = { roles: ["ADMIN"], linkedStudentIds: [] };
  const linkedParent: FeeViewer = { roles: ["PARENT"], linkedStudentIds: ["stu-1"] };
  const otherParent: FeeViewer = { roles: ["PARENT"], linkedStudentIds: ["stu-2"] };
  const teacher: FeeViewer = { roles: ["TEACHER"], linkedStudentIds: [] };

  it("shows an admin every invoice", () => {
    expect(canViewInvoice(admin, "stu-1")).toBe(true);
    expect(canViewInvoice(admin, "stu-9")).toBe(true);
  });

  it("shows a guardian only their own linked children", () => {
    expect(canViewInvoice(linkedParent, "stu-1")).toBe(true);
    expect(canViewInvoice(linkedParent, "stu-2")).toBe(false);
    expect(canViewInvoice(otherParent, "stu-1")).toBe(false);
  });

  it("shows a teacher nothing", () => {
    expect(canViewInvoice(teacher, "stu-1")).toBe(false);
  });
});
