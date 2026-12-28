/**
 * API DTO → UI model mappers.
 *
 * The pages were built against the shapes in `data/db` (flat student rows,
 * "First – A" class labels, title-case statuses). The backend speaks Prisma:
 * camelCase names split across fields, ALL-CAPS enums, nested relations.
 * Every conversion happens here — pages never see raw API JSON.
 */
import type {
  AppNotification,
  Application,
  AttendanceRow,
  ClassRow,
  Exam,
  Mark,
  Notice,
  Payment,
  Student,
  Teacher,
} from "../data/db";

/* ------------------------------- helpers ------------------------------- */

const titleCase = (value: string | null | undefined) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : "";

const datePart = (value: string | null | undefined): string =>
  value ? value.slice(0, 10) : "";

/** stable avatar variant (1..6) so the same person keeps the same colour */
const photoFor = (seed: string) => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 6) + 1;
};

const todayISO = () => new Date().toISOString().slice(0, 10);

/* ------------------------------ academics ------------------------------ */

export type ApiSchool = {
  id: string;
  code: string;
  name: string;
  timezone: string;
  currency: string;
  academicYears: { id: string; name: string; startDate: string; endDate: string; isCurrent: boolean; status: string }[];
  classes: ApiClass[];
  subjects: ApiSubject[];
  classSubjects: { academicYearId: string; classId: string; subjectId: string }[];
};

export type ApiClass = {
  id: string;
  name: string;
  displayOrder: number;
  status: string;
  sections: ApiSection[];
};

export type ApiSection = { id: string; name: string; status: string };

export type ApiSubject = { id: string; code: string; name: string; status: string };

/**
 * One UI row per class-section (the pages think in "Fifth – A" rows).
 * `classTeacher` is filled from teachers' assignments; `room` is not tracked
 * by the backend yet, so it renders as "—".
 */
export function mapClassRows(
  classes: ApiClass[],
  classTeacherBySection: Map<string, string> = new Map(),
): ClassRow[] {
  const rows: ClassRow[] = [];
  for (const cls of classes) {
    const sections = cls.sections.filter((s) => s.status === "ACTIVE");
    if (sections.length === 0) {
      rows.push({
        id: cls.id,
        className: cls.name,
        section: "",
        classTeacher: classTeacherBySection.get(cls.id) ?? "—",
        room: "—",
        subjects: [],
      });
      continue;
    }
    for (const section of sections) {
      rows.push({
        id: section.id,
        className: cls.name,
        section: section.name,
        classTeacher: classTeacherBySection.get(section.id) ?? "—",
        room: "—",
        subjects: [],
      });
    }
  }
  return rows;
}

/** class names in display order, unique — replaces the static CLASSES list */
export function classNamesOf(classes: ApiClass[]): string[] {
  return [...classes].sort((a, b) => a.displayOrder - b.displayOrder).map((c) => c.name);
}

/** section names for one class — replaces the static sectionOptions() */
export function sectionsOf(classes: ApiClass[], className: string): string[] {
  const cls = classes.find((c) => c.name === className);
  return (cls?.sections ?? []).filter((s) => s.status === "ACTIVE").map((s) => s.name);
}

/* -------------------------------- people ------------------------------- */

export type ApiStudent = {
  id: string;
  admissionNumber: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  fullName?: string;
  gender?: "MALE" | "FEMALE" | "OTHER" | null;
  dateOfBirth?: string | null;
  bloodGroup?: string | null;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
  admissionDate?: string | null;
  status: string;
  currentEnrollment?: {
    className?: string | null;
    sectionName?: string | null;
    rollNumber?: string | null;
    status?: string;
  } | null;
  guardians?: ApiGuardianLink[];
};

export type ApiGuardianLink = {
  relationship?: string;
  isPrimary?: boolean;
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string | null;
  guardian?: { firstName: string; lastName: string; email?: string | null; phone: string };
};

export function mapStudent(dto: ApiStudent): Student {
  const link = dto.guardians?.find((g) => g.isPrimary) ?? dto.guardians?.[0];
  const primary = link?.guardian ?? (link?.firstName ? link : undefined);
  const name = dto.fullName ?? `${dto.firstName} ${dto.lastName}`.trim();
  return {
    id: dto.id,
    admNo: dto.admissionNumber,
    name,
    className: dto.currentEnrollment?.className ?? "",
    section: dto.currentEnrollment?.sectionName ?? "",
    roll: Number(dto.currentEnrollment?.rollNumber ?? 0) || 0,
    gender: dto.gender === "FEMALE" ? "Female" : dto.gender === "MALE" ? "Male" : "Other",
    dob: datePart(dto.dateOfBirth),
    bloodGroup: dto.bloodGroup ?? "—",
    phone: dto.phone ?? "—",
    address: dto.address ?? "—",
    parentName: primary ? `${primary.firstName} ${primary.lastName}`.trim() : "—",
    parentPhone: primary?.phone ?? "—",
    parentEmail: primary?.email ?? "—",
    admissionDate: datePart(dto.admissionDate),
    status: dto.status === "ACTIVE" ? "Active" : "Inactive",
    photoClass: photoFor(dto.id),
  };
}

export type ApiTeacher = {
  id: string;
  userId?: string | null;
  employeeNumber: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  qualification?: string | null;
  joinDate?: string | null;
  status: string;
  assignments?: ApiAssignment[];
};

export type ApiAssignment = {
  id: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  isClassTeacher?: boolean;
  status: string;
  academicYear?: { id: string; name: string };
  class?: { id: string; name: string };
  section?: { id: string; name: string };
  subject?: { id: string; code: string; name: string };
};

export function mapTeacher(dto: ApiTeacher): Teacher {
  const classNames = [
    ...new Set((dto.assignments ?? []).map((a) => a.class?.name).filter(Boolean) as string[]),
  ];
  const subjects = [
    ...new Set((dto.assignments ?? []).map((a) => a.subject?.name).filter(Boolean) as string[]),
  ];
  return {
    id: dto.id,
    name: `${dto.firstName} ${dto.lastName}`.trim(),
    subject: subjects[0] ?? "—",
    classes: classNames,
    phone: dto.phone ?? "—",
    email: dto.email ?? "—",
    experience: dto.joinDate
      ? Math.max(0, new Date().getFullYear() - new Date(dto.joinDate).getFullYear())
      : 0,
    qualification: dto.qualification ?? "—",
    status: dto.status === "ACTIVE" ? "Active" : dto.status === "ON_LEAVE" ? "On Leave" : "Inactive",
    photoClass: photoFor(dto.id),
  };
}

/** Full name from a student-ish row that carries first/last name parts */
export function personName(row: { firstName: string; middleName?: string | null; lastName: string }) {
  return [row.firstName, row.middleName, row.lastName].filter(Boolean).join(" ");
}

/** Non-teaching employee — raw API row, stored as-is (no derived view shape). */
export type ApiStaff = {
  id: string;
  employeeNumber: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  department?: string | null;
  designation?: string | null;
  qualification?: string | null;
  joinDate?: string | null;
  status: "ACTIVE" | "ON_LEAVE" | "INACTIVE" | "LEFT";
  createdAt?: string;
  updatedAt?: string;
};

export type LeavePerson = {
  id: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  employeeNumber: string;
};

/** A leave application — applicant is a teacher XOR staff row from the API. */
export type ApiLeave = {
  id: string;
  kind: "SICK" | "CASUAL" | "EARNED" | "UNPAID" | "OTHER";
  startDate: string;
  endDate: string;
  days: number;
  reason?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  decisionNote?: string | null;
  decidedAt?: string | null;
  decidedBy?: { id: string; displayName?: string | null; email: string } | null;
  teacher?: LeavePerson | null;
  staff?: LeavePerson | null;
  createdAt?: string;
};

/** Which side of the house the applicant is on, for badges and labels. */
export function leaveApplicant(row: ApiLeave): { person: LeavePerson; side: "Teacher" | "Staff" } | null {
  if (row.teacher) return { person: row.teacher, side: "Teacher" };
  if (row.staff) return { person: row.staff, side: "Staff" };
  return null;
}

/** Person fragment embedded in salary structures and payslips. */
export type PayrollPerson = {
  id: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  employeeNumber: string;
  status?: string;
};

/** Salary structure — Decimal money arrives as strings; person is teacher XOR staff. */
export type ApiSalaryStructure = {
  id: string;
  base: string;
  allowances: string;
  status: "ACTIVE" | "INACTIVE";
  teacher?: PayrollPerson | null;
  staff?: PayrollPerson | null;
  createdAt?: string;
  updatedAt?: string;
};

export function structurePerson(row: ApiSalaryStructure): { person: PayrollPerson; side: "Teacher" | "Staff" } | null {
  if (row.teacher) return { person: row.teacher, side: "Teacher" };
  if (row.staff) return { person: row.staff, side: "Staff" };
  return null;
}

/** One month's payroll run — the list row carries count and summed net. */
export type ApiPayrollRun = {
  id: string;
  year: number;
  month: number;
  status: "DRAFT" | "POSTED" | "PAID";
  note?: string | null;
  postedAt?: string | null;
  paidAt?: string | null;
  createdAt?: string;
  payslipCount: number;
  totalNet: number;
};

/** One person's line in a run — amounts already numbers from the API. */
export type ApiPayslipRow = {
  id: string;
  side: "Teacher" | "Staff";
  personId: string | null;
  name: string;
  employeeNumber: string;
  base: number;
  allowances: number;
  gross: number;
  unpaidLeaveDays: number;
  leaveDeduction: number;
  otherDeduction: number;
  net: number;
};

export type ApiPayrollRunDetail = {
  id: string;
  year: number;
  month: number;
  status: "DRAFT" | "POSTED" | "PAID";
  note?: string | null;
  postedAt?: string | null;
  paidAt?: string | null;
  payslips: ApiPayslipRow[];
  totals: { gross: number; leaveDeduction: number; otherDeduction: number; net: number };
};

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const monthLabel = (year: number, month: number) => `${MONTH_NAMES[month - 1]} ${year}`;

/**
 * Class-teacher names per section id (or class id for section-less classes),
 * derived from assignments marked `isClassTeacher` — feeds ClassRow.classTeacher.
 */
export function classTeacherNames(teachers: ApiTeacher[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const t of teachers) {
    for (const a of t.assignments ?? []) {
      if (a.isClassTeacher && a.status === "ACTIVE") {
        if (a.section) map.set(a.section.id, `${t.firstName} ${t.lastName}`.trim());
        else if (a.class) map.set(a.class.id, `${t.firstName} ${t.lastName}`.trim());
      }
    }
  }
  return map;
}

/* -------------------------------- notices ------------------------------ */

export type ApiAudience = {
  type: "ALL" | "ROLE" | "CLASS" | "SECTION";
  role?: string | null;
  classId?: string | null;
  sectionId?: string | null;
};

export type ApiNotice = {
  id: string;
  title: string;
  body: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishAt?: string | null;
  expiresAt?: string | null;
  createdById?: string | null;
  createdAt: string;
  audiences: ApiAudience[];
};

const priorityLabel: Record<ApiNotice["priority"], Notice["priority"]> = {
  URGENT: "Urgent",
  HIGH: "Important",
  NORMAL: "Normal",
  LOW: "Normal",
};

/** compose order used by the notices screen */
export const priorityApi: Record<Notice["priority"], ApiNotice["priority"]> = {
  Urgent: "URGENT",
  Important: "HIGH",
  Normal: "NORMAL",
};

function audienceLabel(
  audience: ApiAudience,
  classById: Map<string, string>,
  sectionById: Map<string, string>,
): { audience: Notice["audience"]; target: string } {
  switch (audience.type) {
    case "ROLE":
      return audience.role === "PARENT"
        ? { audience: "Parents", target: "All parents" }
        : audience.role === "TEACHER"
          ? { audience: "Teachers", target: "All teachers" }
          : { audience: "Entire School", target: "All staff" };
    case "CLASS": {
      const name = audience.classId ? classById.get(audience.classId) : undefined;
      return { audience: "Class", target: name ?? "A class" };
    }
    case "SECTION": {
      const name = audience.sectionId ? sectionById.get(audience.sectionId) : undefined;
      return { audience: "Section", target: name ?? "A section" };
    }
    default:
      return { audience: "Entire School", target: "All classes & sections" };
  }
}

/**
 * One notice row. The backend scopes visibility itself (audience + publish
 * window), so `forRoles` is set to every portal — the client never filters.
 * The author's display name is not on the payload; the writer sees their own
 * name, everyone else sees the school.
 */
export function mapNotice(
  dto: ApiNotice,
  ctx: { classById: Map<string, string>; sectionById: Map<string, string>; viewerId?: string; viewerName?: string },
): Notice {
  const first = dto.audiences[0];
  const label = first
    ? audienceLabel(first, ctx.classById, ctx.sectionById)
    : { audience: "Entire School" as const, target: "All classes & sections" };
  const mine = ctx.viewerId && dto.createdById === ctx.viewerId;
  return {
    id: dto.id,
    title: dto.title,
    body: dto.body,
    audience: label.audience,
    target: label.target,
    priority: priorityLabel[dto.priority],
    author: mine ? (ctx.viewerName ?? "You") : "School",
    authorRole: "admin",
    date: dto.publishAt ?? dto.createdAt,
    push: dto.status !== "DRAFT",
    forRoles: ["admin", "teacher", "parent"],
  };
}

/** UI audience + target label → API audiences (target carries the names) */
export function audiencesFromCompose(
  audience: Notice["audience"],
  target: string,
  classByName: Map<string, string>,
  sectionByLabel: Map<string, string>,
): ApiAudience[] {
  switch (audience) {
    case "Parents":
      return [{ type: "ROLE", role: "PARENT" }];
    case "Teachers":
      return [{ type: "ROLE", role: "TEACHER" }];
    case "Class": {
      const classId = classByName.get(target);
      return classId ? [{ type: "CLASS", classId }] : [{ type: "ALL" }];
    }
    case "Section": {
      const sectionId = sectionByLabel.get(target);
      return sectionId ? [{ type: "SECTION", sectionId }] : [{ type: "ALL" }];
    }
    default:
      return [{ type: "ALL" }];
  }
}

/* ------------------------------ notifications -------------------------- */

export type ApiNotification = {
  id: string;
  readAt?: string | null;
  createdAt: string;
  notice: { id: string; title: string; body: string; priority: ApiNotice["priority"] };
};

export function mapNotification(dto: ApiNotification): AppNotification {
  const kind: AppNotification["kind"] =
    dto.notice.priority === "URGENT" ? "alert" : dto.notice.priority === "HIGH" ? "reminder" : "info";
  return {
    id: dto.id,
    title: dto.notice.title,
    body: dto.notice.body.length > 160 ? dto.notice.body.slice(0, 157) + "…" : dto.notice.body,
    kind,
    date: dto.createdAt,
    forRoles: ["admin", "teacher", "parent"],
    read: Boolean(dto.readAt),
  };
}

/* -------------------------------- attendance --------------------------- */

export type ApiAttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

export function mapAttendanceStatus(status: ApiAttendanceStatus | string): AttendanceRow["status"] {
  return status === "ABSENT" ? "Absent" : status === "LATE" ? "Late" : "Present";
}

export const attendanceApi = (status: AttendanceRow["status"]): ApiAttendanceStatus =>
  status === "Absent" ? "ABSENT" : status === "Late" ? "LATE" : "PRESENT";

export type ApiSession = {
  id: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  date: string;
  class?: { id: string; name: string };
  section?: { id: string; name: string };
  records: { studentId: string; status: ApiAttendanceStatus }[];
  summary: { total: number; present: number; absent: number; late: number; excused: number; percentage: number };
};

/** flatten every session record into the per-student rows the pages consume */
export function mapSessions(sessions: ApiSession[]): AttendanceRow[] {
  return sessions.flatMap((s) => {
    const date = datePart(s.date);
    return s.records.map((r) => ({ studentId: r.studentId, date, status: mapAttendanceStatus(r.status) }));
  });
}

export type ApiRoster = {
  students: {
    id: string;
    admissionNumber: string;
    fullName: string;
    rollNumber?: string | null;
    status?: ApiAttendanceStatus | null;
  }[];
  session: ApiSession | null;
};

/* --------------------------------- exams ------------------------------ */

/** The school's configurable grade scale; `scale: null` means the default applies. */
export type ApiGradeScale = {
  scale: {
    id: string;
    name: string;
    bands: { label: string; minPercent: number; gpa?: number | null }[];
  } | null;
};

export type ApiExam = {
  id: string;
  name: string;
  description?: string | null;
  examDate?: string | null;
  status: "ACTIVE" | "INACTIVE";
  term?: { id: string; name: string } | null;
  academicYear?: { id: string; name: string };
  _count?: { sheets: number };
};

export type ApiSheet = {
  id: string;
  examId: string;
  sectionId: string;
  subjectId: string;
  maxMarks: number;
  passMarks: number;
  status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED";
  /** status changes the API currently allows for this sheet */
  availableTransitions?: ("DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED")[];
  exam: { id: string; name: string; examDate?: string | null };
  section: { id: string; name: string; class: { id: string; name: string } };
  subject: { id: string; code: string; name: string };
  marks: {
    studentId: string;
    marksObtained: number | null;
    student: { id: string; admissionNumber: string; firstName: string; middleName?: string | null; lastName: string };
    result?: { percentage: number; passed: boolean; grade: string } | null;
  }[];
  summary: { entered: number; passed: number; failed: number; average: number };
};

/**
 * Exams are school-scoped on the backend (no class), so the UI "status" is
 * derived from the exam date: future → Upcoming, past → Completed, otherwise
 * In Progress. Class/subjects/max marks come from the exam's sheets.
 */
export function mapExam(dto: ApiExam, sheets: ApiSheet[] = []): Exam {
  const date = datePart(dto.examDate);
  const today = todayISO();
  const status: Exam["status"] = !date ? "Upcoming" : date > today ? "Upcoming" : date < today ? "Completed" : "In Progress";
  const subjects = [...new Set(sheets.map((s) => s.subject.name))];
  return {
    id: dto.id,
    name: dto.name,
    term: dto.term?.name ?? dto.academicYear?.name ?? "—",
    className: sheets[0] ? `${sheets[0].section.class.name}` : "All classes",
    from: date,
    to: date,
    status,
    maxMarks: sheets[0]?.maxMarks ?? 100,
    subjects,
  };
}

/** sheet rows → the flat marks the grade math consumes */
export function mapSheetMarks(sheets: ApiSheet[]): Mark[] {
  return sheets.flatMap((sheet) =>
    sheet.marks.map((m) => ({
      studentId: m.studentId,
      examId: sheet.examId,
      subject: sheet.subject.name,
      marks: m.marksObtained ?? 0,
      max: sheet.maxMarks,
      sectionId: sheet.sectionId,
      grade: m.result?.grade,
      passed: m.result?.passed,
    })),
  );
}

/* ---------------------------------- fees ------------------------------ */

export type ApiPaymentMethod = "CASH" | "CARD" | "BANK_TRANSFER" | "UPI" | "CHEQUE" | "OTHER";

export type ApiInvoice = {
  id: string;
  studentId: string;
  invoiceNumber: string;
  dueDate: string;
  note?: string | null;
  student: { id: string; admissionNumber: string; firstName: string; middleName?: string | null; lastName: string };
  academicYear?: { id: string; name: string };
  structure?: { id: string; name: string } | null;
  items: { id: string; label: string; amount: string }[];
  payments: {
    id: string;
    amount: string;
    method: ApiPaymentMethod;
    receiptNumber: string;
    paidAt: string;
  }[];
  total: number;
  paid: number;
  balance: number;
  state: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE";
};

const methodLabel: Record<ApiPaymentMethod, Payment["mode"]> = {
  CASH: "Cash",
  CARD: "Card",
  BANK_TRANSFER: "Bank Transfer",
  UPI: "UPI",
  CHEQUE: "Bank Transfer",
  OTHER: "Cash",
};

/**
 * One invoice → one payment row: `amount` is the billed total, `status` the
 * invoice state, and `paid`/`balance` carry the exact money movement so the
 * dashboards can sum truthfully instead of guessing from status.
 */
export function mapInvoice(dto: ApiInvoice): Payment {
  const latest = dto.payments[0];
  return {
    id: dto.id,
    receiptNo: dto.invoiceNumber,
    studentId: dto.studentId,
    amount: dto.total,
    date: datePart(dto.dueDate),
    mode: latest ? methodLabel[latest.method] : "Cash",
    head: dto.structure?.name ?? "Tuition Fee",
    status: dto.state === "PAID" ? "Paid" : dto.state === "OVERDUE" ? "Overdue" : "Pending",
    paid: dto.paid,
    balance: dto.balance,
    studentName: personName(dto.student),
  };
}

/* -------------------------------- admissions -------------------------- */

export type ApiApplication = {
  id: string;
  applicationNumber: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  guardianFirstName: string;
  guardianLastName: string;
  guardianPhone: string;
  guardianEmail?: string | null;
  status: string;
  notes?: string | null;
  createdAt: string;
  appliedClass?: { id: string; name: string } | null;
};

const applicationStatus: Record<string, Application["status"]> = {
  ENQUIRY: "New",
  APPLICATION: "New",
  DOCUMENT_REVIEW: "Under Review",
  INTERVIEW: "Under Review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  ENROLLED: "Approved",
};

export function mapApplication(dto: ApiApplication): Application {
  return {
    id: dto.id,
    name: [dto.firstName, dto.middleName, dto.lastName].filter(Boolean).join(" "),
    applyingFor: dto.appliedClass?.name ?? "—",
    parentName: `${dto.guardianFirstName} ${dto.guardianLastName}`.trim(),
    parentPhone: dto.guardianPhone,
    prevSchool: dto.notes ?? "—",
    date: datePart(dto.createdAt),
    status: applicationStatus[dto.status] ?? "New",
    photoClass: photoFor(dto.id),
  };
}

/** UI decision → the sanctioned backend transition */
export const applicationTransition: Record<Application["status"], string> = {
  New: "APPLICATION",
  "Under Review": "DOCUMENT_REVIEW",
  Approved: "APPROVED",
  Rejected: "REJECTED",
};

/* ------------------------------- results ------------------------------ */

export type ApiChildResult = {
  student: { id: string; admissionNumber: string; firstName: string; middleName?: string | null; lastName: string };
  results: {
    examId: string;
    examName: string;
    examDate?: string | null;
    academicYear: string;
    subject: { id: string; code: string; name: string };
    marksObtained: number | null;
    maxMarks: number;
    passMarks: number;
    result?: { percentage: number; passed: boolean; grade: string } | null;
    publishedAt?: string | null;
  }[];
};

/** grouped child results → flat exams + marks for the parent screens */
export function mapChildResults(rows: ApiChildResult[]): { exams: Exam[]; marks: Mark[] } {
  const exams = new Map<string, Exam>();
  const marks: Mark[] = [];
  for (const row of rows) {
    for (const r of row.results) {
      if (!exams.has(r.examId)) {
        exams.set(r.examId, {
          id: r.examId,
          name: r.examName,
          term: r.academicYear,
          className: "—",
          from: datePart(r.examDate),
          to: datePart(r.examDate),
          status: "Completed",
          maxMarks: r.maxMarks,
          subjects: [],
        });
      }
      const exam = exams.get(r.examId)!;
      if (!exam.subjects.includes(r.subject.name)) exam.subjects.push(r.subject.name);
      marks.push({
        studentId: row.student.id,
        examId: r.examId,
        subject: r.subject.name,
        marks: r.marksObtained ?? 0,
        max: r.maxMarks,
        grade: r.result?.grade,
        passed: r.result?.passed,
      });
    }
  }
  return { exams: [...exams.values()], marks };
}

export { titleCase };
