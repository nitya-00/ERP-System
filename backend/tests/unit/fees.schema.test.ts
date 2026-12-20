import { describe, expect, it } from "vitest";
import {
  createStructureSchema,
  generateInvoicesSchema,
  recordPaymentSchema,
} from "../../src/modules/fees/fees.schema.js";

const yearId = "cmh00000000000000000000aa";
const classId = "cmh00000000000000000000bb";

describe("fee validation", () => {
  it("requires at least one labelled item and coerces amounts", () => {
    const structure = createStructureSchema.parse({
      academicYearId: yearId,
      classId,
      name: "Class 8 fees 2026-27",
      items: [
        { label: "Tuition", amount: "4500" },
        { label: "Lab", amount: 500.5 },
      ],
    });
    expect(structure.items[0]).toEqual({ label: "Tuition", amount: 4500 });
    expect(structure.items[1].amount).toBe(500.5);
    expect(() =>
      createStructureSchema.parse({ academicYearId: yearId, classId, name: "Empty", items: [] }),
    ).toThrow("A structure needs at least one fee item.");
  });

  it("rejects a negative fee amount", () => {
    expect(() =>
      createStructureSchema.parse({
        academicYearId: yearId,
        classId,
        name: "Bad",
        items: [{ label: "Tuition", amount: -1 }],
      }),
    ).toThrow();
  });

  it("coerces the due date when generating invoices", () => {
    const generated = generateInvoicesSchema.parse({ dueDate: "2026-04-15" });
    expect(generated.dueDate).toBeInstanceOf(Date);
    expect(generateInvoicesSchema.parse({ dueDate: "2026-04-15", sectionId: yearId }).sectionId).toBe(yearId);
  });

  it("requires a positive amount and a known payment method", () => {
    const payment = recordPaymentSchema.parse({ amount: "1500", method: "UPI", transactionRef: "TXN-1" });
    expect(payment).toEqual({ amount: 1500, method: "UPI", transactionRef: "TXN-1", receiptNumber: undefined, note: undefined });
    expect(() => recordPaymentSchema.parse({ amount: 0, method: "UPI" })).toThrow();
    expect(() => recordPaymentSchema.parse({ amount: -5, method: "UPI" })).toThrow();
    expect(() => recordPaymentSchema.parse({ amount: 100, method: "BITCOIN" })).toThrow();
  });
});
