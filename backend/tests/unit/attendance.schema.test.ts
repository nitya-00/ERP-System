import { describe, expect, it } from "vitest";
import { rosterQuerySchema, saveSessionSchema, updateSessionSchema } from "../../src/modules/attendance/attendance.schema.js";

const validSession = {
  academicYearId: "cmh00000000000000000000aa",
  classId: "cmh00000000000000000000bb",
  sectionId: "cmh00000000000000000000cc",
  date: "2026-12-20",
  records: [
    { studentId: "cmh00000000000000000000dd", status: "PRESENT" },
    { studentId: "cmh00000000000000000000ee", status: "LATE", note: "bus delay" },
  ],
};

describe("attendance validation", () => {
  it("accepts a register and coerces the date", () => {
    const session = saveSessionSchema.parse(validSession);
    expect(session.date).toBeInstanceOf(Date);
    expect(session.records).toHaveLength(2);
    expect(session.records[1]).toEqual({ studentId: "cmh00000000000000000000ee", status: "LATE", note: "bus delay" });
  });

  it("requires at least one student and a known status", () => {
    expect(() => saveSessionSchema.parse({ ...validSession, records: [] })).toThrow(
      "At least one student must be marked.",
    );
    expect(() =>
      saveSessionSchema.parse({ ...validSession, records: [{ studentId: "cmh00000000000000000000dd", status: "SLEEPING" }] }),
    ).toThrow();
  });

  it("requires real identifiers for the roster query", () => {
    expect(() => rosterQuerySchema.parse({ sectionId: "nope", academicYearId: "nope" })).toThrow();
    expect(rosterQuerySchema.parse({ sectionId: "cmh00000000000000000000cc", academicYearId: "cmh00000000000000000000aa" })).toEqual({
      sectionId: "cmh00000000000000000000cc",
      academicYearId: "cmh00000000000000000000aa",
      date: undefined,
    });
  });

  it("only accepts records when updating an existing register", () => {
    expect(updateSessionSchema.parse({ records: validSession.records })).toEqual({ records: validSession.records });
    expect(updateSessionSchema.parse({ date: "2026-12-21", records: validSession.records })).toEqual({
      records: validSession.records,
    });
  });
});
