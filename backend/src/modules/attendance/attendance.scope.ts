import type { Role } from "../../common/constants/roles.js";

/**
 * Attendance scope and maths kept pure so the rules can be tested without a
 * database: who may take a register, and how a summary is calculated.
 */
export type AttendanceViewer = {
  roles: Role[];
  /** Sections the viewer teaches this year; empty for admins and parents. */
  teacherSectionIds: string[];
};

export function canMarkAttendance(viewer: AttendanceViewer, sectionId: string): boolean {
  if (viewer.roles.includes("ADMIN")) return true;
  if (viewer.roles.includes("TEACHER")) return viewer.teacherSectionIds.includes(sectionId);
  return false;
}

/** Reading a register is the same decision as writing one, plus admin oversight. */
export function canViewSession(viewer: AttendanceViewer, sectionId: string): boolean {
  return canMarkAttendance(viewer, sectionId);
}

export type AttendanceStatusValue = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

export type AttendanceSummary = {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  /** Attendance is present + late counted against every recorded student. */
  percentage: number;
};

/**
 * Percentages are always derived from records, never stored: a summary cannot
 * drift from the register it describes. LATE counts as attended.
 */
export function summarize(records: Array<{ status: AttendanceStatusValue }>): AttendanceSummary {
  const count = (status: AttendanceStatusValue) => records.filter((record) => record.status === status).length;
  const present = count("PRESENT");
  const late = count("LATE");
  const absent = count("ABSENT");
  const excused = count("EXCUSED");
  const total = records.length;

  return {
    total,
    present,
    absent,
    late,
    excused,
    percentage: total === 0 ? 0 : Math.round(((present + late) / total) * 1000) / 10,
  };
}
