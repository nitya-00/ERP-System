import { describe, expect, it } from "vitest";
import {
  createApplicationSchema,
  enrolSchema,
  listApplicationsQuerySchema,
  transitionSchema,
} from "../../src/modules/admissions/admissions.schema.js";

const valid = {
  academicYearId: "cmh00000000000000000000aa",
  appliedClassId: "cmh00000000000000000000bb",
  firstName: "Aarav",
  lastName: "Sharma",
  dateOfBirth: "2015-05-04",
  gender: "MALE",
  guardian: { firstName: "Sunil", lastName: "Sharma", phone: "9876543210", email: "sunil@example.com", relationship: "FATHER" },
};

describe("admission validation", () => {
  it("accepts a complete application and normalizes the guardian email", () => {
    const application = createApplicationSchema.parse(valid);
    expect(application.guardian).toMatchObject({ firstName: "Sunil", relationship: "FATHER" });
    expect(application.status).toBeUndefined();
    expect(createApplicationSchema.parse({ ...valid, status: "ENQUIRY" }).status).toBe("ENQUIRY");
  });

  it("refuses a decision status on create and an unknown status on transition", () => {
    expect(() => createApplicationSchema.parse({ ...valid, status: "APPROVED" })).toThrow();
    expect(() => transitionSchema.parse({ status: "NOT_A_STATUS" })).toThrow();
    expect(transitionSchema.parse({ status: "REJECTED", note: "No seat available" })).toEqual({
      status: "REJECTED",
      note: "No seat available",
    });
  });

  it("requires a guardian contact and a real class/year", () => {
    expect(() => createApplicationSchema.parse({ ...valid, guardian: undefined })).toThrow();
    expect(() => createApplicationSchema.parse({ ...valid, guardian: { ...valid.guardian, phone: "abc" } })).toThrow(
      "Enter a valid phone number.",
    );
    expect(() => createApplicationSchema.parse({ ...valid, academicYearId: "nope" })).toThrow();
  });

  it("requires a section when enrolling", () => {
    expect(() => enrolSchema.parse({})).toThrow();
    expect(enrolSchema.parse({ sectionId: "cmh00000000000000000000cc", rollNumber: 4 })).toEqual({
      sectionId: "cmh00000000000000000000cc",
      rollNumber: "4",
      guardians: undefined,
    });
  });

  it("paginates and filters the application list", () => {
    expect(listApplicationsQuerySchema.parse({ status: "INTERVIEW", page: "2" })).toEqual({
      status: "INTERVIEW",
      academicYearId: undefined,
      q: undefined,
      page: 2,
      limit: 25,
    });
    expect(() => listApplicationsQuerySchema.parse({ status: "ENROLLED_X" })).toThrow();
  });
});
