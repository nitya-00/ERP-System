import { describe, expect, it } from "vitest";
import {
  availableSheetTransitions,
  canEnterMarks,
  canTransition,
  canTransitionSheet,
  gradeFor,
  summarizeSheet,
  type SheetViewer,
} from "../../src/modules/exams/exams.scope.js";

const admin: SheetViewer = { roles: ["ADMIN"], teacherAssignments: [] };
const mathsTeacher: SheetViewer = {
  roles: ["TEACHER"],
  teacherAssignments: [{ academicYearId: "yr-1", sectionId: "sec-a", subjectId: "sub-maths" }],
};
const parent: SheetViewer = { roles: ["PARENT"], teacherAssignments: [] };

const mathsSheet = { academicYearId: "yr-1", sectionId: "sec-a", subjectId: "sub-maths" };
const otherSheet = { academicYearId: "yr-1", sectionId: "sec-b", subjectId: "sub-maths" };
const otherYearSheet = { academicYearId: "yr-2", sectionId: "sec-a", subjectId: "sub-maths" };

describe("marks entry scope", () => {
  it("lets an admin mark any sheet", () => {
    expect(canEnterMarks(admin, mathsSheet)).toBe(true);
    expect(canEnterMarks(admin, otherSheet)).toBe(true);
  });

  it("lets a teacher mark only their assigned section, subject and year", () => {
    expect(canEnterMarks(mathsTeacher, mathsSheet)).toBe(true);
    expect(canEnterMarks(mathsTeacher, otherSheet)).toBe(false);
    expect(canEnterMarks(mathsTeacher, otherYearSheet)).toBe(false);
  });

  it("never lets a parent enter marks", () => {
    expect(canEnterMarks(parent, mathsSheet)).toBe(false);
  });
});

describe("sheet workflow", () => {
  it("walks forward through verification to publication", () => {
    expect(canTransitionSheet("DRAFT", "SUBMITTED")).toBe(true);
    expect(canTransitionSheet("SUBMITTED", "VERIFIED")).toBe(true);
    expect(canTransitionSheet("VERIFIED", "PUBLISHED")).toBe(true);
  });

  it("allows one step back for corrections and nothing else", () => {
    expect(canTransitionSheet("SUBMITTED", "DRAFT")).toBe(true);
    expect(canTransitionSheet("VERIFIED", "SUBMITTED")).toBe(false);
    expect(canTransitionSheet("PUBLISHED", "VERIFIED")).toBe(false);
    expect(canTransitionSheet("DRAFT", "VERIFIED")).toBe(false);
    expect(canTransitionSheet("DRAFT", "PUBLISHED")).toBe(false);
  });

  it("treats published sheets as final", () => {
    expect(availableSheetTransitions("PUBLISHED")).toEqual([]);
    expect(canTransitionSheet("PUBLISHED", "DRAFT")).toBe(false);
  });

  it("lets a teacher only submit, and only their own sheet", () => {
    expect(canTransition(mathsTeacher, "DRAFT", "SUBMITTED")).toBe(true);
    expect(canTransition(mathsTeacher, "SUBMITTED", "VERIFIED")).toBe(false);
    expect(canTransition(mathsTeacher, "VERIFIED", "PUBLISHED")).toBe(false);
    expect(canTransition(mathsTeacher, "SUBMITTED", "DRAFT")).toBe(false);
    expect(canTransition(parent, "DRAFT", "SUBMITTED")).toBe(false);
  });

  it("lets an admin take any allowed step", () => {
    expect(canTransition(admin, "DRAFT", "SUBMITTED")).toBe(true);
    expect(canTransition(admin, "SUBMITTED", "VERIFIED")).toBe(true);
    expect(canTransition(admin, "SUBMITTED", "DRAFT")).toBe(true);
    expect(canTransition(admin, "DRAFT", "PUBLISHED")).toBe(false);
  });
});

describe("grading", () => {
  it("never returns a grade for an unentered mark", () => {
    expect(gradeFor(null, 100, 35)).toBeNull();
  });

  it("grades against the sheet's pass mark, not a fixed threshold", () => {
    expect(gradeFor(34, 100, 35)).toMatchObject({ passed: false, grade: "F" });
    expect(gradeFor(35, 100, 35)).toMatchObject({ passed: true, grade: "E" });
    expect(gradeFor(49, 50, 20)).toMatchObject({ percentage: 98, grade: "A+" });
  });

  it("walks the letter bands by percentage", () => {
    expect(gradeFor(90, 100, 35)?.grade).toBe("A+");
    expect(gradeFor(85, 100, 35)?.grade).toBe("A");
    expect(gradeFor(72, 100, 35)?.grade).toBe("B");
    expect(gradeFor(61, 100, 35)?.grade).toBe("C");
    expect(gradeFor(55, 100, 35)?.grade).toBe("D");
    expect(gradeFor(40, 100, 35)?.grade).toBe("E");
  });

  it("rounds percentages to one decimal", () => {
    expect(gradeFor(67, 100, 35)?.percentage).toBe(67);
    expect(gradeFor(2, 3, 1)?.percentage).toBe(66.7);
    // 1/3 rounds to 33.3%; it clears the sheet's pass mark of 1, so it passes
    // with the lowest band rather than failing outright.
    expect(gradeFor(1, 3, 1)).toMatchObject({ percentage: 33.3, passed: true, grade: "E" });
  });
});

describe("sheet summary", () => {
  it("summarises only entered marks and derives the average from records", () => {
    expect(summarizeSheet([null, 80, 40, 30], 100, 35)).toEqual({
      entered: 3,
      passed: 2,
      failed: 1,
      average: 50,
    });
    expect(summarizeSheet([], 100, 35)).toEqual({ entered: 0, passed: 0, failed: 0, average: 0 });
  });

  it("counts a failed student as entered but not passed", () => {
    const summary = summarizeSheet([10], 100, 35);
    expect(summary).toEqual({ entered: 1, passed: 0, failed: 1, average: 10 });
  });
});
