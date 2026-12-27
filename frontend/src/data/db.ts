// ============================================================
// School ERP — shared types + pure helpers.
//
// This file used to ship the mock database (students, marks,
// payments, notices…). Every list now comes from the live API
// through `store/AppContext`; only types, formatting and date
// helpers live here.
// ============================================================

export type Role = "admin" | "teacher" | "parent";

export type Student = {
  id: string;
  admNo: string;
  name: string;
  className: string;
  section: string;
  roll: number;
  gender: "Male" | "Female" | "Other";
  dob: string;
  bloodGroup: string;
  phone: string;
  address: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  admissionDate: string;
  status: "Active" | "Pending" | "Inactive";
  photoClass: number;
};

export type Teacher = {
  id: string;
  name: string;
  subject: string;
  classes: string[];
  phone: string;
  email: string;
  experience: number;
  qualification: string;
  status: "Active" | "On Leave" | "Inactive";
  photoClass: number;
};

export type ClassRow = {
  id: string;
  className: string;
  section: string;
  classTeacher: string;
  room: string;
  subjects: string[];
};

export type Application = {
  id: string;
  name: string;
  applyingFor: string;
  parentName: string;
  parentPhone: string;
  prevSchool: string;
  date: string;
  status: "New" | "Under Review" | "Approved" | "Rejected";
  photoClass: number;
};

export type Payment = {
  id: string;
  receiptNo: string;
  studentId: string;
  amount: number;
  date: string;
  mode: "Cash" | "UPI" | "Card" | "Bank Transfer";
  head: string;
  status: "Paid" | "Pending" | "Overdue";
  /** money actually received / still due (invoice-derived, always live) */
  paid?: number;
  balance?: number;
  studentName?: string;
};

export type Exam = {
  id: string;
  name: string;
  term: string;
  className: string;
  from: string;
  to: string;
  status: "Upcoming" | "In Progress" | "Completed";
  maxMarks: number;
  subjects: string[];
};

export type Mark = {
  studentId: string;
  examId: string;
  subject: string;
  marks: number;
  max: number;
  /** section the mark sheet belongs to — needed to target the right sheet on save */
  sectionId?: string;
  /** server-computed from the school's grade scale, when a mark exists */
  grade?: string;
  passed?: boolean;
};

export type AttendanceRow = {
  studentId: string;
  date: string;
  status: "Present" | "Absent" | "Late";
};

export type Audience =
  | "Entire School"
  | "Class"
  | "Section"
  | "Parents"
  | "Teachers";

export type Notice = {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  target: string;
  priority: "Urgent" | "Important" | "Normal";
  author: string;
  authorRole: Role;
  date: string;
  push: boolean;
  forRoles: Role[];
};

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  kind: "alert" | "info" | "success" | "reminder";
  date: string;
  forRoles: Role[];
  read: boolean;
};

/* ---------------------------------------------------------
   Dates — everything is anchored to the real current date
--------------------------------------------------------- */
const pad = (n: number) => String(n).padStart(2, "0");

export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayISO = () => isoOf(new Date());

export const dateOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return isoOf(d);
};

export const todayLong = () =>
  new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** the last `n` weekdays ending today (today is always included) */
export function recentSchoolDays(n: number): string[] {
  const out = [todayISO()];
  const d = new Date();
  while (out.length < n) {
    d.setDate(d.getDate() - 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) out.push(isoOf(d));
  }
  return out.reverse();
}

/** rolling 14-weekday window the attendance registers render */
export const ATTENDANCE_DATES = recentSchoolDays(14);

/** "First – A" for rows that carry a section, "Nursery" when they do not */
export const classLabel = (className: string, section?: string) =>
  section ? `${className} – ${section}` : className;

/** live head-count for a class/section */
export const strength = (
  list: { className: string; section: string }[],
  className: string,
  section: string,
) => list.filter((s) => s.className === className && s.section === section).length;

export const PASS_PERCENT = 33;

export type TeacherExam = {
  id: string;
  name: string;
  maxMarks: number;
  from: string;
  to: string;
  status: "In Progress" | "Upcoming";
};

/**
 * Branding details the API does not carry yet (contact info, logo).
 * The school *name* and academic session come from `/academics/setup`
 * through AppContext — use `useApp().school` for those.
 */
export const BRANDING = {
  shortName: "New Horizon Academy",
  /** drop a file path here (e.g. "/logo.svg") to switch every slot to the image */
  logo: null as string | null,
  logoPlaceholder: "Logo / Image 1",
  address: "Sector 21, Rohini, New Delhi — 110086",
  phone: "+91 11 4567 8900",
  email: "office@newhorizonacademy.edu.in",
};

/* ---------------------------------------------------------
   Grades & formatting
--------------------------------------------------------- */

/** One band of the school's configurable grade scale (inclusive minimum %). */
export type GradeBand = { label: string; minPercent: number; gpa?: number | null };

/**
 * Built-in fallback matching the API's default grading (no scale configured):
 * below the school's pass mark is F, above it the ladder applies — the same
 * rule the API applies to stored marks without a configured scale.
 */
export const DEFAULT_GRADE_BANDS: GradeBand[] = [
  { label: "A+", minPercent: 90 },
  { label: "A", minPercent: 80 },
  { label: "B", minPercent: 70 },
  { label: "C", minPercent: 60 },
  { label: "D", minPercent: 50 },
  { label: "E", minPercent: PASS_PERCENT },
  { label: "F", minPercent: 0 },
];

/**
 * Percentage → letter grade using the school's scale when configured, else the
 * built-in bands — the same rule the API applies to stored marks, so a screen
 * that only has a percentage (an average, say) grades exactly like the report.
 */
export const gradeForPct = (pct: number, bands?: GradeBand[] | null) => {
  const scale = bands && bands.length > 0 ? bands : DEFAULT_GRADE_BANDS;
  const sorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);
  return (sorted.find((band) => pct >= band.minPercent) ?? sorted[sorted.length - 1]).label;
};

export const gradeColor = (g: string) =>
  g.startsWith("A") ? "b-success" : g.startsWith("B") ? "b-info" : g.startsWith("C") ? "b-warning" : "b-danger";

export const inr = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });

export const initials = (name: string) =>
  name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

/** "29 September 2026" — for an ISO date (YYYY-MM-DD) or today's date */
export const fmtLong = (d?: string) =>
  new Date(d ? `${d}T00:00:00` : Date.now()).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

export const relTime = (d: string) => {
  const diff = (Date.now() - new Date(d).getTime()) / 60000;
  if (diff < 1) return "just now";
  if (diff < 60) return `${Math.max(1, Math.round(diff))} min ago`;
  if (diff < 1440) return `${Math.round(diff / 60)} hr ago`;
  const days = Math.round(diff / 1440);
  if (days < 30) return `${days} day${days > 1 ? "s" : ""} ago`;
  return fmtDate(d);
};
