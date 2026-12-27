import type { Role } from "../../common/constants/roles.js";

/**
 * Marks-sheet workflow and grading kept pure so both can be tested without a
 * database: which status changes are allowed, who may make them, and how a
 * mark becomes a grade.
 */
export type ExamStatusValue = "DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED";

const TRANSITIONS: Record<ExamStatusValue, ExamStatusValue[]> = {
  DRAFT: ["SUBMITTED"],
  // Admin can send a submitted sheet back for corrections.
  SUBMITTED: ["DRAFT", "VERIFIED"],
  VERIFIED: ["PUBLISHED"],
  // Published results are final: re-opening goes through a new exam.
  PUBLISHED: [],
};

export function canTransitionSheet(from: ExamStatusValue, to: ExamStatusValue): boolean {
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function availableSheetTransitions(from: ExamStatusValue): ExamStatusValue[] {
  return TRANSITIONS[from] ?? [];
}

export type SheetViewer = {
  roles: Role[];
  /** Exam sheets the viewer may enter marks for: year + section + subject. */
  teacherAssignments: Array<{ academicYearId: string; sectionId: string; subjectId: string }>;
};

/**
 * Marks entry is open to admins, and to a teacher only where they hold an
 * active assignment matching the sheet's section and subject for the exam's
 * year. A teacher can never mark an unassigned class.
 */
export function canEnterMarks(
  viewer: SheetViewer,
  sheet: { academicYearId: string; sectionId: string; subjectId: string },
): boolean {
  if (viewer.roles.includes("ADMIN")) return true;
  if (!viewer.roles.includes("TEACHER")) return false;
  return viewer.teacherAssignments.some(
    (assignment) =>
      assignment.academicYearId === sheet.academicYearId &&
      assignment.sectionId === sheet.sectionId &&
      assignment.subjectId === sheet.subjectId,
  );
}

/**
 * Teachers submit their own sheets; verification, publication, and sending a
 * sheet back are administrator decisions.
 */
export function canTransition(
  viewer: SheetViewer,
  from: ExamStatusValue,
  to: ExamStatusValue,
): boolean {
  if (!canTransitionSheet(from, to)) return false;
  if (viewer.roles.includes("ADMIN")) return true;
  if (!viewer.roles.includes("TEACHER")) return false;
  // A teacher may only submit their own sheets: verification, publication and
  // sending a sheet back are administrator decisions.
  return to === "SUBMITTED";
}

export type GradeResult = {
  percentage: number;
  passed: boolean;
  grade: string;
};

/** One configurable band from the school's active grade scale. */
export type GradeBandValue = { label: string; minPercent: number };

/**
 * Grades derive from the mark and the sheet's thresholds, never from a stored
 * value, so a threshold correction cannot leave stale grades behind.
 *
 * When the school has configured a grade scale, the scale's bands decide the
 * letter (highest band whose inclusive minimum the percentage reaches); pass
 * or fail stays a function of the sheet's pass mark. Without a scale the
 * built-in default bands apply.
 */
export function gradeFor(
  marksObtained: number | null,
  maxMarks: number,
  passMarks: number,
  bands?: GradeBandValue[] | null,
): GradeResult | null {
  if (marksObtained === null || marksObtained === undefined) return null;
  const percentage = maxMarks === 0 ? 0 : Math.round((marksObtained / maxMarks) * 1000) / 10;
  const passed = marksObtained >= passMarks;
  if (bands && bands.length > 0) {
    // Sorted highest-first so the first band whose floor the percentage meets wins.
    const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
    const band = sorted.find(({ minPercent }) => percentage >= minPercent) ?? sorted[sorted.length - 1];
    return { percentage, passed, grade: band.label };
  }
  if (!passed) return { percentage, passed: false, grade: "F" };
  if (percentage >= 90) return { percentage, passed: true, grade: "A+" };
  if (percentage >= 80) return { percentage, passed: true, grade: "A" };
  if (percentage >= 70) return { percentage, passed: true, grade: "B" };
  if (percentage >= 60) return { percentage, passed: true, grade: "C" };
  if (percentage >= 50) return { percentage, passed: true, grade: "D" };
  return { percentage, passed: true, grade: "E" };
}

export type SheetSummary = {
  entered: number;
  passed: number;
  failed: number;
  average: number;
};

/** The summary is always derived from entered marks, never stored. */
export function summarizeSheet(
  marks: Array<number | null>,
  maxMarks: number,
  passMarks: number,
): SheetSummary {
  const entered = marks.filter((mark): mark is number => mark !== null && mark !== undefined);
  const grades = entered.map((mark) => gradeFor(mark, maxMarks, passMarks)!);
  const passed = grades.filter((grade) => grade.passed).length;
  return {
    entered: entered.length,
    passed,
    failed: entered.length - passed,
    average:
      entered.length === 0
        ? 0
        : Math.round(
            (entered.reduce((total, mark) => total + mark, 0) / entered.length / maxMarks) * 1000,
          ) / 10,
  };
}
