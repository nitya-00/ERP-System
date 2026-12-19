import { describe, expect, it } from "vitest";
import { canMarkAttendance, canViewSession, summarize, type AttendanceViewer } from "../../src/modules/attendance/attendance.scope.js";

const admin: AttendanceViewer = { roles: ["ADMIN"], teacherSectionIds: [] };
const classTeacher: AttendanceViewer = { roles: ["TEACHER"], teacherSectionIds: ["sec-a", "sec-b"] };
const parent: AttendanceViewer = { roles: ["PARENT"], teacherSectionIds: [] };

describe("attendance summary", () => {
  it("reports zeros for an empty register", () => {
    expect(summarize([])).toEqual({ total: 0, present: 0, absent: 0, late: 0, excused: 0, percentage: 0 });
  });

  it("counts LATE as attended and EXCUSED as not attended", () => {
    const records = [
      { status: "PRESENT" as const },
      { status: "PRESENT" as const },
      { status: "LATE" as const },
      { status: "ABSENT" as const },
      { status: "EXCUSED" as const },
    ];

    expect(summarize(records)).toEqual({
      total: 5,
      present: 2,
      absent: 1,
      late: 1,
      excused: 1,
      percentage: 60,
    });
  });

  it("rounds to one decimal place", () => {
    expect(summarize([{ status: "PRESENT" }, { status: "PRESENT" }, { status: "ABSENT" }]).percentage).toBe(66.7);
    expect(summarize([{ status: "PRESENT" }, { status: "LATE" }]).percentage).toBe(100);
  });

  it("derives the percentage from records only, never a stored value", () => {
    const oneMissed = summarize([{ status: "PRESENT" }, { status: "PRESENT" }, { status: "ABSENT" }]);
    const oneMore = summarize([{ status: "PRESENT" }, { status: "PRESENT" }, { status: "ABSENT" }, { status: "PRESENT" }]);

    expect(oneMissed.percentage).toBe(66.7);
    expect(oneMore.percentage).toBe(75);
  });
});

describe("attendance scope", () => {
  it("lets an admin take any register", () => {
    expect(canMarkAttendance(admin, "sec-a")).toBe(true);
    expect(canMarkAttendance(admin, "sec-z")).toBe(true);
    expect(canViewSession(admin, "sec-z")).toBe(true);
  });

  it("lets a teacher mark only the sections they are assigned to", () => {
    expect(canMarkAttendance(classTeacher, "sec-a")).toBe(true);
    expect(canMarkAttendance(classTeacher, "sec-b")).toBe(true);
    expect(canMarkAttendance(classTeacher, "sec-c")).toBe(false);
    expect(canViewSession(classTeacher, "sec-c")).toBe(false);
  });

  it("never lets a parent take or read a register through this path", () => {
    expect(canMarkAttendance(parent, "sec-a")).toBe(false);
    expect(canViewSession(parent, "sec-a")).toBe(false);
  });
});
