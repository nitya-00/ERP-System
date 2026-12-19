import type { Role } from "../../common/constants/roles.js";

/**
 * What the signed-in person is allowed to reach, resolved once per request:
 * which sections a teacher actually teaches, and which students a guardian is
 * explicitly linked to. A shared phone number never appears here.
 */
export type StudentViewer = {
  roles: Role[];
  teacherSectionIds: string[];
  linkedStudentIds: string[];
};

export type ViewableStudent = {
  id: string;
  /** The section of the student's current ACTIVE enrolment, when there is one. */
  currentSectionId: string | null;
};

/**
 * Admins see everything in their school, guardians only their linked children,
 * and teachers only students placed in a section they are assigned to. Nobody
 * else gets through, and a teacher without a placement sees nobody.
 */
export function canViewStudent(viewer: StudentViewer, student: ViewableStudent): boolean {
  if (viewer.roles.includes("ADMIN")) return true;
  if (viewer.roles.includes("PARENT")) return viewer.linkedStudentIds.includes(student.id);
  if (viewer.roles.includes("TEACHER")) {
    return student.currentSectionId !== null && viewer.teacherSectionIds.includes(student.currentSectionId);
  }
  return false;
}

export type StudentRecord = {
  id: string;
  admissionNumber: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender: string | null;
  dateOfBirth: Date | null;
  bloodGroup: string | null;
  phone: string | null;
  address: string | null;
  email: string | null;
  admissionDate: Date | null;
  status: string;
};

export type StudentGuardian = {
  id: string;
  guardianId: string;
  relationship: string;
  isPrimary: boolean;
  canReceiveNotifications: boolean;
  guardian: { firstName: string; lastName: string; phone: string; email: string | null; occupation: string | null };
};

export type StudentPlacement = {
  id: string;
  academicYearId: string;
  academicYear: { name: string };
  classId: string;
  class: { name: string };
  sectionId: string;
  section: { name: string };
  rollNumber: string | null;
  status: string;
};

export type EnrichedStudent = StudentRecord & {
  currentEnrollment: StudentPlacement | null;
  enrollments: StudentPlacement[];
  guardians: StudentGuardian[];
};

export function fullName(student: Pick<StudentRecord, "firstName" | "middleName" | "lastName">) {
  return [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ");
}

function placementDTO(placement: StudentPlacement) {
  return {
    id: placement.id,
    academicYearId: placement.academicYearId,
    academicYearName: placement.academicYear.name,
    classId: placement.classId,
    className: placement.class.name,
    sectionId: placement.sectionId,
    sectionName: placement.section.name,
    rollNumber: placement.rollNumber,
    status: placement.status,
  };
}

/**
 * Role-appropriate projections. Teachers receive the academic placement only —
 * no contact details, address, blood group, or guardian records — while a
 * guardian receives the full record of their own child.
 */
export function studentDTO(student: EnrichedStudent, viewer: StudentViewer) {
  const placement = student.currentEnrollment ? placementDTO(student.currentEnrollment) : null;
  const base = {
    id: student.id,
    admissionNumber: student.admissionNumber,
    firstName: student.firstName,
    middleName: student.middleName,
    lastName: student.lastName,
    fullName: fullName(student),
    gender: student.gender,
    dateOfBirth: student.dateOfBirth,
    status: student.status,
    currentEnrollment: placement,
  };

  if (viewer.roles.includes("TEACHER") && !viewer.roles.includes("ADMIN")) {
    return { ...base, rollNumber: placement?.rollNumber ?? null };
  }

  return {
    ...base,
    bloodGroup: student.bloodGroup,
    phone: student.phone,
    address: student.address,
    email: student.email,
    admissionDate: student.admissionDate,
    enrollments: student.enrollments.map(placementDTO),
    guardians: student.guardians.map((link) => ({
      id: link.id,
      guardianId: link.guardianId,
      firstName: link.guardian.firstName,
      lastName: link.guardian.lastName,
      phone: link.guardian.phone,
      email: link.guardian.email,
      occupation: link.guardian.occupation,
      relationship: link.relationship,
      isPrimary: link.isPrimary,
      canReceiveNotifications: link.canReceiveNotifications,
    })),
  };
}
