import { describe, expect, it } from "vitest";
import { csvCell, defaulters, reportFilename, toCsv } from "../../src/modules/reports/reports.scope.js";

describe("CSV serialization", () => {
  it("writes plain values untouched", () => {
    expect(csvCell("Aarav Sharma")).toBe("Aarav Sharma");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(66.7)).toBe("66.7");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(csvCell("Sharma, Aarav")).toBe('"Sharma, Aarav"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralizes spreadsheet formula injection", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+919876543210")).toBe("'+919876543210");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    // A value that needs both escaping and neutralizing.
    expect(csvCell('=cmd|" /C calc"!A')).toBe(`"'=cmd|"" /C calc""!A"`);
  });

  it("renders dates as ISO calendar dates", () => {
    expect(csvCell(new Date("2026-12-20T18:30:00.000Z"))).toBe("2026-12-20");
  });

  it("serializes a whole report with CRLF line endings", () => {
    const csv = toCsv(
      [
        { header: "Name", key: "name" },
        { header: "Balance", key: "balance" },
      ],
      [
        { name: "Aarav Sharma", balance: 3500 },
        { name: "Sharma, Aarav", balance: null },
      ],
    );
    expect(csv).toBe("Name,Balance\r\nAarav Sharma,3500\r\n\"Sharma, Aarav\",");
  });

  it("names files with the run date", () => {
    expect(reportFilename("students", new Date("2026-12-20T10:00:00.000Z"))).toBe("students-2026-12-20.csv");
    expect(
      reportFilename("results-10th", new Date("2026-12-20T10:00:00.000Z")),
    ).toBe("results-10th-2026-12-20.csv");
  });
});

describe("defaulter report", () => {
  const now = new Date("2026-12-20T10:00:00.000Z");
  const invoice = (over: Partial<{ invoiceNumber: string; studentName: string; admissionNumber: string; dueDate: Date; total: number; paid: number }>) => ({
    invoiceNumber: "INV-1",
    studentName: "Aarav Sharma",
    admissionNumber: "ADM-1",
    dueDate: new Date("2026-11-30T00:00:00.000Z"),
    total: 5000,
    paid: 0,
    ...over,
  });

  it("includes only overdue invoices with an outstanding balance", () => {
    const rows = defaulters(
      [
        invoice({}),
        invoice({ invoiceNumber: "INV-2", dueDate: new Date("2027-01-31T00:00:00.000Z") }),
        invoice({ invoiceNumber: "INV-3", paid: 5000 }),
      ],
      now,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].invoiceNumber).toBe("INV-1");
    expect(rows[0].daysOverdue).toBe(20);
    expect(rows[0].balance).toBe(5000);
  });

  it("keeps a partially paid invoice overdue and counts its balance", () => {
    const rows = defaulters([invoice({ paid: 1500 })], now);
    expect(rows[0].balance).toBe(3500);
    expect(rows[0].daysOverdue).toBe(20);
  });

  it("sorts worst-first: most overdue, then largest balance", () => {
    const rows = defaulters(
      [
        invoice({ invoiceNumber: "A", dueDate: new Date("2026-12-19T00:00:00.000Z"), total: 9000 }),
        invoice({ invoiceNumber: "B", dueDate: new Date("2026-10-01T00:00:00.000Z"), total: 1000 }),
        invoice({ invoiceNumber: "C", dueDate: new Date("2026-12-19T00:00:00.000Z"), total: 1000 }),
      ],
      now,
    );
    expect(rows.map(({ invoiceNumber }) => invoiceNumber)).toEqual(["B", "A", "C"]);
  });

  it("never reports a due date of today as overdue", () => {
    expect(defaulters([invoice({ dueDate: new Date("2026-12-20T00:00:00.000Z") })], now)).toEqual([]);
  });
});
