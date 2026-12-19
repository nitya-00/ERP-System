import { describe, expect, it } from "vitest";
import {
  createAssignmentSchema,
  createTeacherSchema,
  teacherLoginSchema,
  updateTeacherSchema,
} from "../../src/modules/teachers/teachers.schema.js";

describe("teacher validation", () => {
  it("normalizes contact data and turns blank fields into null", () => {
    const teacher = createTeacherSchema.parse({
      employeeNumber: " T-001 ",
      firstName: "Anjali",
      lastName: "Deshpande",
      email: "  Anjali@School.Edu ",
      phone: "",
      middleName: "",
    });

    expect(teacher.employeeNumber).toBe("T-001");
    expect(teacher.email).toBe("anjali@school.edu");
    expect(teacher.phone).toBeNull();
    expect(teacher.middleName).toBeNull();
  });

  it("rejects an invalid phone number and a missing name", () => {
    expect(() => createTeacherSchema.parse({
      employeeNumber: "T-001", firstName: "Anjali", lastName: "Deshpande", phone: "call me",
    })).toThrow("Enter a valid phone number.");
    expect(() => createTeacherSchema.parse({ employeeNumber: "T-001", lastName: "Deshpande" })).toThrow();
  });

  it("accepts partial updates", () => {
    expect(updateTeacherSchema.parse({ designation: "Head of Department" })).toEqual({
      designation: "Head of Department",
    });
    expect(() => updateTeacherSchema.parse({ employeeNumber: "" })).toThrow();
  });

  it("requires real identifiers for an assignment", () => {
    expect(() => createAssignmentSchema.parse({
      academicYearId: "not-an-id", classId: "not-an-id", sectionId: "not-an-id", subjectId: "not-an-id",
    })).toThrow();
  });

  it("treats a blank login email as absent and enforces a usable password", () => {
    expect(teacherLoginSchema.parse({ email: "" })).toEqual({ email: null, password: undefined });
    expect(() => teacherLoginSchema.parse({ password: "short" })).toThrow();
  });
});
