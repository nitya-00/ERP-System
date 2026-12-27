import { describe, expect, it } from "vitest";
import {
  createExamSchema,
  createSheetSchema,
  listExamsQuerySchema,
  saveMarksSchema,
  transitionSheetSchema,
  upsertGradeScaleSchema,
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

describe("grade scale validation", () => {
  const bands = [
    { label: "A+", minPercent: 90 },
    { label: "B", minPercent: 60 },
    { label: "F", minPercent: 0, gpa: 0 },
  ];

  it("accepts a named scale with bands and coerces numeric strings", () => {
    const scale = upsertGradeScaleSchema.parse({ name: " Report card scale ", bands: bands.map((b) => ({ ...b, minPercent: String(b.minPercent) })) });
    expect(scale.name).toBe("Report card scale");
    expect(scale.bands).toHaveLength(3);
    expect(scale.bands[2]).toEqual({ label: "F", minPercent: 0, gpa: 0 });
  });

  it("requires a band that starts at 0 so every score maps to a grade", () => {
    expect(() =>
      upsertGradeScaleSchema.parse({ name: "Scale", bands: [{ label: "A", minPercent: 90 }] }),
    ).toThrow("One band must start at 0%");
  });

  it("rejects duplicate labels, duplicate minimums and an empty scale", () => {
    expect(() =>
      upsertGradeScaleSchema.parse({ name: "Scale", bands: [{ label: "A", minPercent: 90 }, { label: "a", minPercent: 0 }] }),
    ).toThrow("Each grade needs a unique label.");
    expect(() =>
      upsertGradeScaleSchema.parse({ name: "Scale", bands: [{ label: "A", minPercent: 50 }, { label: "B", minPercent: 50 }] }),
    ).toThrow("distinct minimum percentage");
    expect(() => upsertGradeScaleSchema.parse({ name: "Scale", bands: [] })).toThrow("Add at least one grade band.");
    expect(() => upsertGradeScaleSchema.parse({ name: "", bands })).toThrow();
  });
});
