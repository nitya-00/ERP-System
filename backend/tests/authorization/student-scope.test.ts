import { describe, expect, it } from "vitest";
import { canViewStudent, studentDTO, type EnrichedStudent, type StudentViewer } from "../../src/modules/students/students.scope.js";

const admin: StudentViewer = { roles: ["ADMIN"], teacherSectionIds: [], linkedStudentIds: [] };
const linkedParent: StudentViewer = { roles: ["PARENT"], teacherSectionIds: [], linkedStudentIds: ["stu-1"] };
const otherParent: StudentViewer = { roles: ["PARENT"], teacherSectionIds: [], linkedStudentIds: ["stu-2"] };
const mathsTeacher: StudentViewer = { roles: ["TEACHER"], teacherSectionIds: ["sec-maths"], linkedStudentIds: [] };

const inMaths = { id: "stu-1", currentSectionId: "sec-maths" as string | null };
const elsewhere = { id: "stu-2", currentSectionId: "sec-other" as string | null };
const unplaced = { id: "stu-3", currentSectionId: null };

describe("student access scope", () => {
  it("lets an admin see every student", () => {
    expect(canViewStudent(admin, inMaths)).toBe(true);
    expect(canViewStudent(admin, elsewhere)).toBe(true);
    expect(canViewStudent(admin, unplaced)).toBe(true);
  });

  it("shows a guardian only their own linked children", () => {
    expect(canViewStudent(linkedParent, inMaths)).toBe(true);
    expect(canViewStudent(otherParent, inMaths)).toBe(false);
    expect(canViewStudent(linkedParent, elsewhere)).toBe(false);
  });

  it("shows a teacher only students placed in a section they teach", () => {
    expect(canViewStudent(mathsTeacher, inMaths)).toBe(true);
    expect(canViewStudent(mathsTeacher, elsewhere)).toBe(false);
    expect(canViewStudent(mathsTeacher, unplaced)).toBe(false);
  });

  it("denies viewers with no role at all", () => {
    const nobody: StudentViewer = { roles: [], teacherSectionIds: [], linkedStudentIds: [] };
    expect(canViewStudent(nobody, inMaths)).toBe(false);
  });

  it("denies a teacher whose assignments do not include any section", () => {
    const idleTeacher: StudentViewer = { roles: ["TEACHER"], teacherSectionIds: [], linkedStudentIds: [] };
    expect(canViewStudent(idleTeacher, inMaths)).toBe(false);
  });
});

const student: EnrichedStudent = {
  id: "stu-1",
  admissionNumber: "ADM-2401",
  firstName: "Aarav",
  middleName: null,
  lastName: "Sharma",
  gender: "MALE",
  dateOfBirth: new Date("2015-05-04"),
  bloodGroup: "B+",
  phone: "9876543210",
  address: "12 Mango Street",
  email: "aarav@school.edu",
  admissionDate: new Date("2026-04-01"),
  status: "ACTIVE",
  currentEnrollment: {
    id: "enr-1",
    academicYearId: "yr-1",
    academicYear: { name: "2026-27" },
    classId: "cls-8",
    class: { name: "8th" },
    sectionId: "sec-a",
    section: { name: "A" },
    rollNumber: "7",
    status: "ACTIVE",
  },
  enrollments: [],
  guardians: [
    {
      id: "link-1",
      guardianId: "gua-1",
      relationship: "FATHER",
      isPrimary: true,
      canReceiveNotifications: true,
      guardian: { firstName: "Sunil", lastName: "Sharma", phone: "9876543210", email: "sunil@example.com", occupation: "Engineer" },
    },
  ],
};

describe("student projections", () => {
  it("gives a teacher the academic placement only", () => {
    const dto = studentDTO(student, mathsTeacher) as Record<string, unknown>;

    expect(dto.fullName).toBe("Aarav Sharma");
    expect(dto.currentEnrollment).toMatchObject({ className: "8th", sectionName: "A", rollNumber: "7" });
    expect(dto).not.toHaveProperty("bloodGroup");
    expect(dto).not.toHaveProperty("address");
    expect(dto).not.toHaveProperty("phone");
    expect(dto).not.toHaveProperty("guardians");
    expect(dto).not.toHaveProperty("enrollments");
  });

  it("gives a guardian the full record of their child", () => {
    const dto = studentDTO(student, linkedParent) as Record<string, unknown>;

    expect(dto.bloodGroup).toBe("B+");
    expect(dto.address).toBe("12 Mango Street");
    expect(dto.guardians).toEqual([
      expect.objectContaining({ guardianId: "gua-1", relationship: "FATHER", isPrimary: true, firstName: "Sunil" }),
    ]);
  });
});
