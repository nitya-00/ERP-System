import { describe, expect, it } from "vitest";
import {
  applyLeaveSchema,
  decisionSchema,
  listLeaveQuerySchema,
  recordLeaveSchema,
} from "../../src/modules/leave/leave.schema.js";
import { leaveDays } from "../../src/modules/leave/leave.service.js";

describe("leave validation", () => {
  it("computes inclusive calendar days", () => {
    expect(leaveDays(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z"))).toBe(1);
    expect(leaveDays(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-03T00:00:00Z"))).toBe(3);
    expect(leaveDays(new Date("2026-12-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z"))).toBe(31);
  });

  it("accepts a well-formed self-application and normalizes the reason", () => {
    const input = applyLeaveSchema.parse({
      kind: "SICK",
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      reason: "  Flu  ",
    });

    expect(input.kind).toBe("SICK");
    expect(input.reason).toBe("Flu");
    expect(input.endDate >= input.startDate).toBe(true);
  });

  it("rejects an end date before the start date and an unknown kind", () => {
    expect(() =>
      applyLeaveSchema.parse({ kind: "SICK", startDate: "2026-12-05", endDate: "2026-12-01" }),
    ).toThrow("End date cannot be before the start date.");
    expect(() => applyLeaveSchema.parse({ kind: "MATERNITY", startDate: "2026-12-01", endDate: "2026-12-02" })).toThrow();
  });

  it("requires exactly one applicant when an admin records leave", () => {
    const both = { kind: "CASUAL", startDate: "2026-12-01", endDate: "2026-12-02", teacherId: "cmh00000000000000000000aa", staffId: "cmh00000000000000000000bb" };
    const none = { kind: "CASUAL", startDate: "2026-12-01", endDate: "2026-12-02" };

    expect(() => recordLeaveSchema.parse(both)).toThrow("Pick exactly one teacher or staff member.");
    expect(() => recordLeaveSchema.parse(none)).toThrow();
    expect(recordLeaveSchema.parse({ ...none, staffId: "cmh00000000000000000000bb" }).status).toBeUndefined();
    expect(recordLeaveSchema.parse({ ...none, staffId: "cmh00000000000000000000bb", status: "APPROVED" }).status).toBe("APPROVED");
  });

  it("accepts only APPROVED or REJECTED decisions and filters the list", () => {
    expect(decisionSchema.parse({ status: "REJECTED", note: "Term exams" }).note).toBe("Term exams");
    expect(() => decisionSchema.parse({ status: "PENDING" })).toThrow();
    expect(listLeaveQuerySchema.parse({ status: "PENDING", kind: "SICK", q: " flu " })).toEqual({
      status: "PENDING",
      kind: "SICK",
      q: "flu",
    });
    expect(() => listLeaveQuerySchema.parse({ status: "MAYBE" })).toThrow();
  });
});
