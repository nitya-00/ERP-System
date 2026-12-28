import { describe, expect, it } from "vitest";
import {
  payslipUpdateSchema,
  runCreateSchema,
  runTransitionSchema,
  structureSchema,
  structureUpdateSchema,
} from "../../src/modules/payroll/payroll.schema.js";
import { daysInMonth, overlapDays, round2 } from "../../src/modules/payroll/payroll.service.js";

describe("payroll validation", () => {
  it("requires exactly one person on a salary structure", () => {
    const base = { base: 45000 };
    expect(structureSchema.parse({ ...base, teacherId: "cmh00000000000000000000aa" }).allowances).toBeUndefined();
    expect(() => structureSchema.parse(base)).toThrow("Pick exactly one teacher or staff member.");
    expect(() =>
      structureSchema.parse({ ...base, teacherId: "cmh00000000000000000000aa", staffId: "cmh00000000000000000000bb" }),
    ).toThrow("Pick exactly one teacher or staff member.");
  });

  it("rejects zero, negative and absurd money", () => {
    expect(() => structureSchema.parse({ staffId: "cmh00000000000000000000bb", base: 0 })).toThrow(
      "Amount must be greater than zero.",
    );
    expect(() => structureSchema.parse({ staffId: "cmh00000000000000000000bb", base: -5 })).toThrow();
    expect(() => structureSchema.parse({ staffId: "cmh00000000000000000000bb", base: 99_999_999 })).toThrow();
    expect(structureSchema.parse({ staffId: "cmh00000000000000000000bb", base: "45000.50" }).base).toBe(45000.5);
  });

  it("keeps structure updates partial and person-free", () => {
    expect(structureUpdateSchema.parse({ status: "INACTIVE" }).status).toBe("INACTIVE");
    expect(() => structureUpdateSchema.parse({})).toThrow("Nothing to update.");
    // the person link is simply not a valid update field
    expect(() => structureUpdateSchema.parse({ teacherId: "cmh00000000000000000000aa" })).toThrow();
  });

  it("bounds run months and only allows forward transitions", () => {
    expect(runCreateSchema.parse({ year: "2026", month: "12" })).toEqual({ year: 2026, month: 12, note: undefined });
    expect(() => runCreateSchema.parse({ year: 2026, month: 13 })).toThrow();
    expect(() => runCreateSchema.parse({ year: 1999, month: 6 })).toThrow();
    expect(runTransitionSchema.parse({ status: "POSTED" }).status).toBe("POSTED");
    expect(() => runTransitionSchema.parse({ status: "DRAFT" })).toThrow();
    expect(() => runTransitionSchema.parse({ status: "PAID" })).not.toThrow();
  });

  it("accepts a non-negative payslip adjustment", () => {
    expect(payslipUpdateSchema.parse({ otherDeduction: "1250.50" }).otherDeduction).toBe(1250.5);
    expect(() => payslipUpdateSchema.parse({ otherDeduction: -1 })).toThrow();
  });
});

describe("payroll math", () => {
  it("rounds money to paise", () => {
    expect(round2(45000)).toBe(45000);
    expect(round2(1000 / 3)).toBe(333.33);
    expect(round2(2903.225)).toBe(2903.23);
  });

  it("knows the days in a month, including February in a leap year", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("computes the inclusive overlap between leave and a month", () => {
    const monthStart = new Date("2026-12-01T00:00:00Z");
    const monthEnd = new Date("2026-12-31T00:00:00Z");
    // fully inside
    expect(overlapDays(new Date("2026-12-28T00:00:00Z"), new Date("2026-12-30T00:00:00Z"), monthStart, monthEnd)).toBe(3);
    // straddles the boundary — only the days inside count
    expect(overlapDays(new Date("2026-11-29T00:00:00Z"), new Date("2026-12-02T00:00:00Z"), monthStart, monthEnd)).toBe(2);
    // entirely before / after
    expect(overlapDays(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-05T00:00:00Z"), monthStart, monthEnd)).toBe(0);
    expect(overlapDays(new Date("2027-01-01T00:00:00Z"), new Date("2027-01-05T00:00:00Z"), monthStart, monthEnd)).toBe(0);
  });
});
