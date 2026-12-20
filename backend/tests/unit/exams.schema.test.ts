import { describe, expect, it } from "vitest";
import {
  createExamSchema,
  createSheetSchema,
  listExamsQuerySchema,
  saveMarksSchema,
  transitionSheetSchema,
} from "../../src/modules/exams/exams.schema.js";

const yearId = "cmh00000000000000000000aa";

describe("exam validation", () => {
  it("accepts a complete exam and normalizes blanks", () => {
    const exam = createExamSchema.parse({
      academicYearId: yearId,
      name: " Mid-Term 2026 ",
      description: "",
      examDate: "2026-10-01",
    });
    expect(exam.name).toBe("Mid-Term 2026");
    expect(exam.description).toBeNull();
    expect(exam.examDate).toBeInstanceOf(Date);
  });

  it("requires the year and a name", () => {
    expect(() => createExamSchema.parse({ name: "" })).toThrow();
    expect(() => createExamSchema.parse({ academicYearId: "nope", name: "Test" })).toThrow();
  });

  it("rejects pass marks above maximum marks", () => {
    expect(() => createSheetSchema.parse({ sectionId: yearId, subjectId: yearId, maxMarks: 40, passMarks: 50 })).toThrow(
      "Pass marks cannot exceed maximum marks.",
    );
    expect(createSheetSchema.parse({ sectionId: yearId, subjectId: yearId, maxMarks: "40", passMarks: "14" })).toMatchObject({
      maxMarks: 40,
      passMarks: 14,
    });
  });

  it("accepts null marks for students not yet entered", () => {
    const payload = saveMarksSchema.parse({
      marks: [
        { studentId: "cmh00000000000000000000bb", marksObtained: 38.5, note: "" },
        { studentId: "cmh00000000000000000000cc", marksObtained: null },
      ],
    });
    expect(payload.marks[0]).toEqual({ studentId: "cmh00000000000000000000bb", marksObtained: 38.5, note: null });
    expect(payload.marks[1].marksObtained).toBeNull();
  });

  it("rejects an empty sheet, a duplicate student, or a negative mark", () => {
    expect(() => saveMarksSchema.parse({ marks: [] })).toThrow("Enter at least one mark.");
    expect(() =>
      saveMarksSchema.parse({
        marks: [
          { studentId: "cmh00000000000000000000bb", marksObtained: 1 },
          { studentId: "cmh00000000000000000000bb", marksObtained: 2 },
        ],
      }),
    ).toThrow("A student can only appear once in a marks sheet.");
    expect(() =>
      saveMarksSchema.parse({ marks: [{ studentId: "cmh00000000000000000000bb", marksObtained: -1 }] }),
    ).toThrow();
  });

  it("accepts only workflow statuses and paginates the exam list", () => {
    expect(transitionSheetSchema.parse({ status: "VERIFIED", note: "Checked against papers" })).toEqual({
      status: "VERIFIED",
      note: "Checked against papers",
    });
    expect(() => transitionSheetSchema.parse({ status: "GRADUATED" })).toThrow();
    expect(listExamsQuerySchema.parse({ page: "3", status: "ACTIVE" })).toMatchObject({ page: 3, status: "ACTIVE", limit: 25 });
  });
});
