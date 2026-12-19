import { describe, expect, it } from "vitest";
import { linkGuardianSchema } from "../../src/modules/guardians/guardians.schema.js";
import {
  createEnrollmentSchema,
  createStudentSchema,
  listStudentsQuerySchema,
  updateStudentSchema,
} from "../../src/modules/students/students.schema.js";

const placement = {
  academicYearId: "cmh00000000000000000000aa",
  classId: "cmh00000000000000000000bb",
  sectionId: "cmh00000000000000000000cc",
};

describe("student validation", () => {
  it("normalizes names, contact data and blanks", () => {
    const student = createStudentSchema.parse({
      admissionNumber: " ADM-2401 ",
      firstName: "Aarav",
      lastName: "Sharma",
      middleName: "",
      email: "  Aarav@School.Edu ",
      phone: "",
      gender: "MALE",
      enrollment: { ...placement, rollNumber: 7 },
      guardians: [{ firstName: "Sunil", lastName: "Sharma", phone: "9876543210", relationship: "FATHER" }],
    });

    expect(student.admissionNumber).toBe("ADM-2401");
    expect(student.middleName).toBeNull();
    expect(student.email).toBe("aarav@school.edu");
    expect(student.phone).toBeNull();
    expect(student.enrollment?.rollNumber).toBe("7");
  });

  it("rejects a future date of birth and an unknown gender", () => {
    expect(() => createStudentSchema.parse({
      admissionNumber: "ADM-1", firstName: "Aarav", lastName: "Sharma", dateOfBirth: "2999-01-01",
    })).toThrow("Date of birth cannot be in the future.");
    expect(() => createStudentSchema.parse({
      admissionNumber: "ADM-1", firstName: "Aarav", lastName: "Sharma", gender: "ROBOT",
    })).toThrow();
  });

  it("accepts partial updates and blank values as null", () => {
    expect(updateStudentSchema.parse({ phone: "", address: "" })).toEqual({ phone: null, address: null });
    expect(() => updateStudentSchema.parse({ admissionNumber: "" })).toThrow();
  });

  it("validates placement identifiers and paginates the list query", () => {
    expect(() => createEnrollmentSchema.parse({ academicYearId: "x", classId: "y", sectionId: "z" })).toThrow();
    expect(listStudentsQuerySchema.parse({ page: "2", limit: "50" })).toEqual({
      page: 2,
      limit: 50,
      q: undefined,
      classId: undefined,
      sectionId: undefined,
      academicYearId: undefined,
      status: undefined,
    });
  });

  it("requires either an existing guardian or enough details to create one", () => {
    expect(() => linkGuardianSchema.parse({ relationship: "FATHER" })).toThrow(
      "Provide an existing guardianId, or the guardian's first name, last name and phone.",
    );
    expect(() => linkGuardianSchema.parse({ guardianId: "cmh00000000000000000000dd", relationship: "MOTHER" })).not.toThrow();
    expect(linkGuardianSchema.parse({ firstName: "Sunil", lastName: "Sharma", phone: "9876543210", relationship: "FATHER" })).toMatchObject({
      firstName: "Sunil",
      relationship: "FATHER",
    });
  });
});
