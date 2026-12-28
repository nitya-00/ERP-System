import { describe, expect, it } from "vitest";
import { createStaffSchema, listStaffQuerySchema, updateStaffSchema } from "../../src/modules/staff/staff.schema.js";

describe("staff validation", () => {
  it("normalizes names, contact data and blanks", () => {
    const staff = createStaffSchema.parse({
      employeeNumber: " STF-101 ",
      firstName: "Meera",
      lastName: "Iyer",
      middleName: "",
      email: "  Meera@School.Edu ",
      phone: "",
      department: "Administration",
      designation: "Front office",
    });

    expect(staff.employeeNumber).toBe("STF-101");
    expect(staff.middleName).toBeNull();
    expect(staff.email).toBe("meera@school.edu");
    expect(staff.phone).toBeNull();
  });

  it("requires the identity fields and rejects bad contact data", () => {
    expect(() => createStaffSchema.parse({ firstName: "Meera", lastName: "Iyer" })).toThrow();
    expect(() => createStaffSchema.parse({ employeeNumber: "STF-1", firstName: "", lastName: "Iyer" })).toThrow();
    expect(() => createStaffSchema.parse({ employeeNumber: "STF-1", firstName: "Meera", lastName: "Iyer", email: "not-an-email" })).toThrow();
    expect(() => createStaffSchema.parse({ employeeNumber: "STF-1", firstName: "Meera", lastName: "Iyer", phone: "abc" })).toThrow();
  });

  it("accepts partial updates, blank values as null and an unknown status", () => {
    expect(updateStaffSchema.parse({ phone: "", designation: "" })).toEqual({ phone: null, designation: null });
    expect(() => updateStaffSchema.parse({ employeeNumber: "" })).toThrow();
    expect(() => updateStaffSchema.parse({ status: "RETIRED" })).toThrow();
    expect(listStaffQuerySchema.parse({ status: "LEFT", q: "  iyer " })).toEqual({ status: "LEFT", q: "iyer" });
    expect(() => listStaffQuerySchema.parse({ status: "NOPE" })).toThrow();
  });
});
