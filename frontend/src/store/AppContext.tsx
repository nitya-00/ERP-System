import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BRANDING,
  classLabel,
  type AppNotification,
  type Application,
  type AttendanceRow,
  type ClassRow,
  type Exam,
  type GradeBand,
  type Mark,
  type Notice,
  type Payment,
  type Role,
  type Student,
  type Teacher,
} from "../data/db";
import { devSignIn, getCurrentIdentity, type ApiIdentity } from "../api/auth";
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut, setAccessToken, setVaultToken } from "../api/client";
import {
  applicationTransition,
  audiencesFromCompose,
  classTeacherNames,
  mapApplication,
  mapAttendanceStatus,
  mapChildResults,
  mapClassRows,
  mapExam,
  mapInvoice,
  mapNotification,
  mapNotice,
  mapSessions,
  mapSheetMarks,
  mapStudent,
  mapTeacher,
  attendanceApi,
  priorityApi,
  type ApiClass,
  type ApiExam,
  type ApiGradeScale,
  type ApiSchool,
  type ApiSheet,
  type ApiStaff,
  type ApiLeave,
  type ApiSalaryStructure,
  type ApiPayrollRun,
  type ApiPayrollRunDetail,
  type ApiStudent,
  type ApiTeacher,
} from "../api/mappers";
import { getSupabaseClient, isAuthConfigured } from "../lib/supabase";

/* ---------------------------------------------------------
   Storage helpers — only the dev token lives in the browser.
   Every list below is fetched from the API; nothing is cached.
--------------------------------------------------------- */
const DEV_TOKEN_KEY = "school-erp-dev-token";
/** previous releases persisted seed data here — drop it on boot */
const LEGACY_KEY = "school-erp-v3";

export type SchoolView = {
  name: string;
  session: string;
  currency: string;
  logo: string | null;
  logoPlaceholder: string;
  address: string;
  phone: string;
  email: string;
};

/** Branding fallback until `/academics/setup` resolves. */
const SCHOOL_FALLBACK = {
  name: BRANDING.shortName,
  currency: "INR",
  address: BRANDING.address,
  phone: BRANDING.phone,
  email: BRANDING.email,
  logo: BRANDING.logo,
  logoPlaceholder: BRANDING.logoPlaceholder,
};

export type FeeStructureView = {
  id: string;
  className: string;
  name: string;
  items: { label: string; amount: number }[];
  total: number;
};

/** Attendance register scope — the API keys sessions by class+section+year. */
export type AttendanceScope = { classId: string; sectionId: string; academicYearId: string };

type DataState = {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  school: SchoolView;
  classes: ClassRow[];
  apiClasses: ApiClass[];
  subjects: { id: string; name: string }[];
  currentYearId: string;
  /** every academic year — the promotion flow picks source and target years */
  academicYears: ApiSchool["academicYears"];
  /** the school's configured grade bands; null while the default applies */
  gradeScale: GradeBand[] | null;
  students: Student[];
  teachers: Teacher[];
  staff: ApiStaff[];
  /** leave applications — teacher: own; admin: school-wide */
  leave: ApiLeave[];
  /** salary structures (admin, behind the finance vault) */
  salaryStructures: ApiSalaryStructure[];
  /** monthly payroll runs (admin, behind the finance vault) */
  payrollRuns: ApiPayrollRun[];
  exams: Exam[];
  marks: Mark[];
  sheets: ApiSheet[];
  attendance: AttendanceRow[];
  payments: Payment[];
  feeStructures: FeeStructureView[];
  notices: Notice[];
  notifications: AppNotification[];
  apps: Application[];
  children: Student[];
};

const emptyData = (): DataState => ({
  status: "idle",
  error: null,
  school: { ...SCHOOL_FALLBACK, session: "—" },
  classes: [],
  apiClasses: [],
  subjects: [],
  currentYearId: "",
  academicYears: [],
  gradeScale: null,
  students: [],
  teachers: [],
  staff: [],
  leave: [],
  salaryStructures: [],
  payrollRuns: [],
  exams: [],
  marks: [],
  sheets: [],
  attendance: [],
  payments: [],
  feeStructures: [],
  notices: [],
  notifications: [],
  apps: [],
  children: [],
});

/* ---------------------------------------------------------
   Context
--------------------------------------------------------- */
export type Toast = { id: number; text: string };

type Ctx = {
  role: Role | null;
  authStatus: "loading" | "authenticated" | "unauthenticated";
  authError: string | null;
  identity: ApiIdentity | null;
  signIn: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  /* live data — fetched from the API after sign-in */
  dataStatus: DataState["status"];
  dataError: string | null;
  refresh: () => Promise<void>;
  school: SchoolView;
  students: Student[];
  teachers: Teacher[];
  /** non-teaching employees (admin-only, STAFF_MANAGE) */
  staff: ApiStaff[];
  /** leave requests — own for teachers, all for admins */
  leave: ApiLeave[];
  /** salary structures — admin only, finance vault (PAYROLL_MANAGE) */
  salaryStructures: ApiSalaryStructure[];
  /** monthly payroll runs — admin only, finance vault (PAYROLL_MANAGE) */
  payrollRuns: ApiPayrollRun[];
  classes: ClassRow[];
  /** raw setup classes — id lookups for mutations (assignments, enrollment) */
  apiClasses: ApiClass[];
  /** the active academic year — every scoped write needs it */
  currentYearId: string;
  /** every academic year, for year-to-year flows like promotion */
  academicYears: ApiSchool["academicYears"];
  /** the school's grade bands (null → built-in default) */
  gradeScale: GradeBand[] | null;
  subjects: { id: string; name: string }[];
  exams: Exam[];
  marks: Mark[];
  /** every loaded marks sheet, with workflow status and available transitions */
  sheets: ApiSheet[];
  attendance: AttendanceRow[];
  payments: Payment[];
  feeStructures: FeeStructureView[];
  notices: Notice[];
  notifications: AppNotification[];
  apps: Application[];
  children: Student[];

  /**
   * Finance vault: admin money figures (totals, dues, receipts) are refused
   * by the server until POST /auth/vault accepts the vault password.
   */
  financeLocked: boolean;
  unlockVault: (password: string) => Promise<string | null>;
  updateProfile: (patch: { displayName?: string; phone?: string }) => Promise<string | null>;

  publishNotice: (n: Omit<Notice, "id" | "date" | "author" | "authorRole">) => Promise<void>;
  toggleNotifRead: (id: string) => Promise<void>;
  markAllNotifsRead: () => Promise<void>;

  saveAttendance: (scope: AttendanceScope, rows: { studentId: string; date: string; status: AttendanceRow["status"] }[]) => Promise<void>;
  saveMarks: (rows: Mark[]) => Promise<void>;
  /** DRAFT → SUBMITTED → VERIFIED → PUBLISHED, per the sheet's allowed steps */
  transitionSheet: (sheetId: string, status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED") => Promise<void>;
  createExam: (input: { name: string; examDate: string }) => Promise<void>;
  createSheet: (examId: string, input: { sectionId: string; subjectId: string; maxMarks: number; passMarks: number }) => Promise<void>;
  saveGradeScale: (input: { name: string; bands: GradeBand[] }) => Promise<void>;
  resetGradeScale: () => Promise<void>;
  promoteStudents: (input: {
    fromAcademicYearId: string;
    classId: string;
    sectionId?: string;
    toAcademicYearId: string;
    toClassId: string;
    toSectionId?: string;
  }) => Promise<{ promoted: number; skipped: number; rollAdjusted: number }>;
  /** create or update a staff record; `id` present → PATCH, absent → POST */
  saveStaff: (input: Partial<ApiStaff> & { employeeNumber: string; firstName: string; lastName: string }, id?: string) => Promise<void>;
  /** teacher self-service: POST /leave/mine (applicant comes from the session) */
  applyLeave: (input: { kind: ApiLeave["kind"]; startDate: string; endDate: string; reason?: string }) => Promise<void>;
  /** admin records leave for a teacher or staff member */
  recordLeave: (input: {
    kind: ApiLeave["kind"];
    startDate: string;
    endDate: string;
    reason?: string;
    teacherId?: string;
    staffId?: string;
    status?: "PENDING" | "APPROVED";
  }) => Promise<void>;
  /** admin: PENDING → APPROVED/REJECTED with an optional note */
  decideLeave: (id: string, status: "APPROVED" | "REJECTED", note?: string) => Promise<void>;
  /** owner withdraws a pending request (admins may too) */
  cancelLeave: (id: string) => Promise<void>;
  /** create or edit a salary structure; `id` present → PATCH, absent → POST */
  saveSalaryStructure: (
    input: { teacherId?: string; staffId?: string; base: number; allowances?: number; status?: "ACTIVE" | "INACTIVE" },
    id?: string,
  ) => Promise<void>;
  /** generate a month's DRAFT run from active structures and unpaid leave */
  generatePayrollRun: (year: number, month: number, note?: string) => Promise<void>;
  /** forward-only: DRAFT → POSTED → PAID */
  transitionPayrollRun: (id: string, status: "POSTED" | "PAID") => Promise<void>;
  /** DRAFT only: recompute payslips from current structures and leave */
  regeneratePayrollRun: (id: string) => Promise<void>;
  /** DRAFT only: manual per-person deduction (advance recovery, penalty) */
  savePayslipDeduction: (id: string, otherDeduction: number) => Promise<void>;
  /** run detail with payslip rows, fetched on demand when a run is opened */
  getPayrollRun: (id: string) => Promise<ApiPayrollRunDetail>;
  addStudent: (s: Omit<Student, "id" | "admNo" | "photoClass">) => Promise<void>;
  decideApplication: (id: string, status: Application["status"]) => Promise<void>;
  addPayment: (invoiceId: string, p: { amount: number; method: string; receiptNumber?: string }) => Promise<void>;
  assignClassTeacher: (teacherId: string, row: ClassRow) => Promise<void>;

  toasts: Toast[];
  toast: (text: string) => void;
  reset: () => void;
};

const AppCtx = createContext<Ctx | null>(null);

type AuthState = {
  status: Ctx["authStatus"];
  role: Role | null;
  identity: ApiIdentity | null;
  error: string | null;
};

function portalRole(identity: ApiIdentity): Role {
  const role = identity.roles.find((value): value is "ADMIN" | "TEACHER" | "PARENT" =>
    ["ADMIN", "TEACHER", "PARENT"].includes(value),
  );
  if (!role) throw new Error("Your account has no supported ERP portal role.");
  return role.toLowerCase() as Role;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DataState>(emptyData);
  const [toasts, setToasts] = useState<Toast[]>([]);
  /** true while the admin's finance-vault password has not been entered */
  const [financeLocked, setFinanceLocked] = useState(false);
  const [auth, setAuth] = useState<AuthState>({
    // Start in "loading" in both modes: a deep-link reload must stay on its
    // URL while the stored token is being restored, not bounce through /login.
    status: "loading",
    role: null,
    identity: null,
    error: null,
  });
  const loadingFor = useRef<string | null>(null);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* private mode — ignore */
    }
  }, []);

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  /* ------------------------- data loading ------------------------- */

  const refresh = useCallback(async () => {
    const identity = auth.identity;
    const role = auth.role;
    if (!identity || !role) return;

    setData((s) => ({ ...s, status: "loading", error: null }));
    try {
      // setup and the role's list fetches are independent — run them together
      const setupPromise = apiGet<ApiSchool>("/academics/setup");

      const can = (p: string) => identity.permissions.includes(p);

      const base: Promise<[string, unknown]>[] = [
        apiGet("/notices?limit=100").then((d) => ["notices", d] as [string, unknown]),
        apiGet("/notifications?limit=100").then((d) => ["notifications", d] as [string, unknown]),
        // grading configuration — every portal displays grades from it
        apiGet<ApiGradeScale>("/grades").then((d) => ["gradeScale", d] as [string, unknown]),
      ];

      if (role === "admin") {
        if (can("ADMIN_STUDENT_VIEW")) base.push(apiGet("/students?limit=100").then((d) => ["students", d] as [string, unknown]));
        if (can("TEACHERS_MANAGE")) base.push(apiGet("/teachers").then((d) => ["teachers", d] as [string, unknown]));
        if (can("STAFF_MANAGE")) base.push(apiGet("/staff").then((d) => ["staff", d] as [string, unknown]));
        if (can("ADMIN_ADMISSIONS_MANAGE")) base.push(apiGet("/admissions?limit=100").then((d) => ["apps", d] as [string, unknown]));
        // The finance vault may be closed: carry the lock state instead of
        // failing the whole refresh — every other list still loads.
        const vaultFetch = (path: string, key: string) =>
          apiGet(path)
            .then((d) => [key, d] as [string, unknown])
            .catch((error: unknown) => {
              if (error instanceof ApiError && error.code === "VAULT_REQUIRED") {
                return ["vaultLocked", true] as [string, unknown];
              }
              throw error;
            });
        if (can("ADMIN_FEES_MANAGE")) {
          base.push(vaultFetch("/fees/invoices?limit=100", "payments"));
          base.push(vaultFetch("/fees/structures?limit=100", "structures"));
        }
        if (can("PAYROLL_MANAGE")) {
          // Same lock contract as fees: a closed vault keeps the arrays empty
          // and flips financeLocked instead of failing the whole refresh.
          base.push(vaultFetch("/payroll/structures", "salaryStructures"));
          base.push(vaultFetch("/payroll/runs", "payrollRuns"));
        }
        base.push(apiGet("/attendance/sessions?limit=100").then((d) => ["sessions", d] as [string, unknown]));
        base.push(apiGet("/exams?limit=100").then((d) => ["exams", d] as [string, unknown]));
        if (can("LEAVE_MANAGE")) base.push(apiGet("/leave").then((d) => ["leave", d] as [string, unknown]));
      } else if (role === "teacher") {
        base.push(apiGet<ApiTeacher>("/teachers/me").then((d) => ["me", d] as [string, unknown]));
        base.push(apiGet("/exams?limit=100").then((d) => ["exams", d] as [string, unknown]));
        base.push(apiGet("/leave/mine").then((d) => ["leave", d] as [string, unknown]));
      } else {
        // parent — only guardian-linked children and their own scope
        base.push(apiGet("/children").then((d) => ["children", d] as [string, unknown]));
        base.push(apiGet("/fees").then((d) => ["payments", d] as [string, unknown]));
        base.push(apiGet("/attendance/children").then((d) => ["childAttendance", d] as [string, unknown]));
        base.push(apiGet("/results/children").then((d) => ["childResults", d] as [string, unknown]));
      }

      const [setup, results] = await Promise.all([setupPromise, Promise.all(base)]);
      const bag = new Map<string, unknown>(results);
      // admin: fee fetches answered VAULT_REQUIRED → money stays behind the lock
      setFinanceLocked(bag.get("vaultLocked") === true);
      const currentYear =
        setup.academicYears.find((y) => y.isCurrent && y.status === "ACTIVE") ??
        setup.academicYears[0];

      /* ---- academics → class rows ---- */
      let apiTeachers = (bag.get("teachers") as ApiTeacher[] | undefined) ?? [];
      let me: ApiTeacher | undefined;
      if (role === "teacher") {
        me = bag.get("me") as ApiTeacher;
        apiTeachers = [me];
      }
      const classes = mapClassRows(setup.classes, classTeacherNames(apiTeachers));

      /* ---- students ---- */
      // teacher: rosters + attendance sessions only need `me`, so start both now
      const teacherRosters =
        role === "teacher" && me ? loadTeacherRosters(me, setup, currentYear?.id ?? "") : null;
      const teacherSessions =
        role === "teacher" && me ? loadTeacherSessions(me, currentYear?.id ?? "") : null;
      let students: Student[] = [];
      if (role === "admin") {
        const payload = bag.get("students") as { items: ApiStudent[] } | undefined;
        students = (payload?.items ?? []).map(mapStudent);
      } else if (role === "teacher") {
        /* teachers only ever see the roster of their own sections */
        students = teacherRosters ? await teacherRosters : [];
      } else {
        students = (bag.get("children") as ApiStudent[] | undefined)?.map(mapStudent) ?? [];
      }

      /* ---- exams + sheets + marks ---- */
      let exams: Exam[] = [];
      let sheets: ApiSheet[] = [];
      let marks: Mark[] = [];
      const examPayload = bag.get("exams") as { items: ApiExam[] } | undefined;
      if (examPayload) {
        const examRows = examPayload.items;
        const sheetLists = await Promise.all(
          examRows.map((e) => apiGet<ApiSheet[]>(`/exams/${e.id}/sheets`).catch(() => [] as ApiSheet[])),
        );
        sheets = sheetLists.flat();
        exams = examRows.map((e) => mapExam(e, sheets.filter((s) => s.examId === e.id)));
        marks = mapSheetMarks(sheets);
      }

      /* ---- parent extras ---- */
      let children: Student[] = [];
      let attendance: AttendanceRow[] = [];
      if (role === "parent") {
        children = students;
        const childRows = bag.get("childAttendance") as
          | { recent?: { date: string; status: string }[]; studentId: string }[]
          | undefined;
        attendance = (childRows ?? []).flatMap((row) =>
          (row.recent ?? []).map((r) => ({
            studentId: row.studentId,
            date: r.date.slice(0, 10),
            status: mapAttendanceStatus(r.status),
          })),
        );
        const childResults = bag.get("childResults") as Parameters<typeof mapChildResults>[0] | undefined;
        if (childResults) {
          const mapped = mapChildResults(childResults);
          exams = mapped.exams;
          marks = mapped.marks;
        }
      }
      if (role === "teacher" || role === "admin") {
        const sessionPayload = bag.get("sessions") as { items?: Parameters<typeof mapSessions>[0] } | undefined;
        if (sessionPayload?.items) attendance = mapSessions(sessionPayload.items);
        if (role === "teacher" && teacherSessions) {
          attendance = await teacherSessions;
        }
      }

      /* ---- notices / notifications / apps / fees ---- */
      const noticePayload = bag.get("notifications") !== undefined
        ? (bag.get("notices") as { items: Parameters<typeof mapNotice>[0][] } | undefined)
        : undefined;
      const classById = new Map(setup.classes.flatMap((c) => [[c.id, c.name] as const, ...c.sections.map((s) => [s.id, `${c.name} – ${s.name}`] as const)]));
      const sectionById = classById;
      const notices = (noticePayload?.items ?? []).map((n) =>
        mapNotice(n, { classById, sectionById, viewerId: identity.id, viewerName: identity.displayName ?? identity.email }),
      );

      const notifPayload = bag.get("notifications") as
        | { items: Parameters<typeof mapNotification>[0][] }
        | undefined;
      const notifications = (notifPayload?.items ?? []).map(mapNotification);

      const apps = ((bag.get("apps") as { items: Parameters<typeof mapApplication>[0][] } | undefined)?.items ?? [])
        .map(mapApplication);

      let payments: Payment[] = [];
      if (role === "parent") {
        payments = ((bag.get("payments") as ApiInvoiceLike[] | undefined) ?? []).map(mapInvoice as never);
      } else {
        payments = ((bag.get("payments") as { items: ApiInvoiceLike[] } | undefined)?.items ?? [])
          .map(mapInvoice as never);
      }

      const feeStructures = ((bag.get("structures") as { items: ApiStructureLike[] } | undefined)?.items ?? []).map(
        (s) => ({
          id: s.id,
          className: s.class?.name ?? "—",
          name: s.name,
          items: (s.items ?? []).map((i) => ({ label: i.label, amount: Number(i.amount) })),
          total: (s.items ?? []).reduce((a, i) => a + Number(i.amount), 0),
        }),
      );

      setData((s) => ({
        ...s,
        status: "ready",
        error: null,
        school: {
          ...SCHOOL_FALLBACK,
          name: setup.name || SCHOOL_FALLBACK.name,
          session: currentYear?.name ?? "—",
          currency: setup.currency,
        },
        classes,
        apiClasses: setup.classes,
        subjects: setup.subjects.filter((x) => x.status === "ACTIVE").map((x) => ({ id: x.id, name: x.name })),
        currentYearId: currentYear?.id ?? "",
        academicYears: setup.academicYears,
        gradeScale: (bag.get("gradeScale") as ApiGradeScale | undefined)?.scale?.bands ?? null,
        students,
        teachers: apiTeachers.map(mapTeacher),
        staff: (bag.get("staff") as ApiStaff[] | undefined) ?? [],
        leave: (bag.get("leave") as ApiLeave[] | undefined) ?? [],
        salaryStructures: (bag.get("salaryStructures") as ApiSalaryStructure[] | undefined) ?? [],
        payrollRuns: (bag.get("payrollRuns") as ApiPayrollRun[] | undefined) ?? [],
        exams,
        marks,
        sheets,
        attendance,
        payments,
        feeStructures,
        notices,
        notifications,
        apps,
        children,
      }));
    } catch (error) {
      console.error("[refresh] failed to load school data:", error);
      setData((s) => ({
        ...s,
        status: "error",
        error: error instanceof Error ? error.message : "Unable to load school data.",
      }));
    }
  }, [auth.identity, auth.role]);

  /* ------------------------- auth wiring ------------------------- */

  const loadIdentity = useCallback(async (accessToken: string) => {
    setAccessToken(accessToken);
    const identity = await getCurrentIdentity(accessToken);
    setAuth({ status: "authenticated", role: portalRole(identity), identity, error: null });
  }, []);

  useEffect(() => {
    if (isAuthConfigured) {
      const supabase = getSupabaseClient();
      supabase.auth.getSession().then(({ data, error }) => {
        if (error || !data.session) {
          setAuth({ status: "unauthenticated", role: null, identity: null, error: error?.message ?? null });
          return;
        }
        loadIdentity(data.session.access_token).catch((identityError: unknown) => {
          setAuth({ status: "unauthenticated", role: null, identity: null, error: identityError instanceof Error ? identityError.message : "Unable to load your ERP account." });
        });
      });
      return;
    }
    // Dev mode: restore the locally issued token, or start signed out.
    const token = localStorage.getItem(DEV_TOKEN_KEY);
    if (!token) {
      setAuth({ status: "unauthenticated", role: null, identity: null, error: null });
      return;
    }
    loadIdentity(token).catch((identityError: unknown) => {
      // Keep the stored token: a transient failure (network blip, rate limit)
      // must not destroy the session — the next reload retries it, and a real
      // sign-in simply overwrites it.
      setAccessToken(null);
      setAuth({
        status: "unauthenticated",
        role: null,
        identity: null,
        error: identityError instanceof Error ? identityError.message : "Your session could not be restored. Please sign in again.",
      });
    });
  }, [loadIdentity]);

  // Fetch every list once per signed-in identity (StrictMode may run twice).
  useEffect(() => {
    if (auth.status !== "authenticated" || !auth.identity) return;
    if (loadingFor.current === auth.identity.id) return;
    loadingFor.current = auth.identity.id;
    void refresh();
  }, [auth.status, auth.identity, refresh]);

  /* ------------------------- mutations ------------------------- */

  const publishNotice = useCallback(async (n: Omit<Notice, "id" | "date" | "author" | "authorRole">) => {
    const classByName = new Map(data.apiClasses.map((c) => [c.name, c.id]));
    const sectionByLabel = new Map(
      data.apiClasses.flatMap((c) => c.sections.map((s) => [`${c.name} – ${s.name}`, s.id] as const)),
    );
    try {
      const created = await apiPost<{ id: string }>("/notices", {
        title: n.title,
        body: n.body,
        priority: priorityApi[n.priority],
        audiences: audiencesFromCompose(n.audience, n.target, classByName, sectionByLabel),
      });
      // Create lands as DRAFT — publish so the audience actually sees it
      // (publishing fans the notice out as notifications to the audience).
      await apiPost(`/notices/${created.id}/publish`, { status: "PUBLISHED" });
      toast(n.push ? "Notice published & push notification sent" : "Notice published");
      await refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to publish notice.");
    }
  }, [data.apiClasses, refresh, toast]);

  const toggleNotifRead = useCallback(async (id: string) => {
    try {
      await apiPost(`/notifications/${id}/read`);
      setData((s) => ({
        ...s,
        notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update notification.");
    }
  }, [toast]);

  const markAllNotifsRead = useCallback(async () => {
    try {
      await apiPost("/notifications/read-all");
      setData((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update notifications.");
    }
  }, [toast]);

  const saveAttendance = useCallback(async (
    scope: AttendanceScope,
    rows: { studentId: string; date: string; status: AttendanceRow["status"] }[],
  ) => {
    if (rows.length === 0) return;
    try {
      const date = rows[0].date;
      const existing = await apiGet<{ items: { id: string; sectionId: string; date: string }[] }>(
        `/attendance/sessions?sectionId=${scope.sectionId}&date=${date}&limit=10`,
      );
      const match = existing.items.find((s) => s.date.slice(0, 10) === date);
      const records = rows.map((r) => ({ studentId: r.studentId, status: attendanceApi(r.status) }));
      if (match) {
        await apiPatch(`/attendance/sessions/${match.id}`, { records });
      } else {
        await apiPost("/attendance/sessions", { ...scope, date, records });
      }
      toast("Attendance saved");
      const sessions = await apiGet<{ items: Parameters<typeof mapSessions>[0] }>("/attendance/sessions?limit=100");
      setData((s) => ({ ...s, attendance: mapSessions(sessions.items) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to save attendance.");
      throw error;
    }
  }, [toast]);

  const saveMarks = useCallback(async (rows: Mark[]) => {
    if (rows.length === 0) {
      toast("Enter at least one mark first");
      return;
    }
    try {
      // One PUT per sheet: group the flat rows by (exam, subject, section) → sheet.
      const bySheet = new Map<string, { studentId: string; marksObtained: number }[]>();
      for (const row of rows) {
        const sheet = data.sheets.find(
          (s) =>
            s.examId === row.examId &&
            s.subject.name === row.subject &&
            (!row.sectionId || s.sectionId === row.sectionId),
        );
        if (!sheet) continue;
        const list = bySheet.get(sheet.id) ?? [];
        list.push({ studentId: row.studentId, marksObtained: row.marks });
        bySheet.set(sheet.id, list);
      }
      if (bySheet.size === 0) {
        toast("No open mark sheet for those rows");
        return;
      }
      for (const [sheetId, marks] of bySheet) {
        await apiPut(`/exams/sheets/${sheetId}/marks`, { marks });
      }
      toast("Marks saved");
      // Reload sheets so summaries/grades reflect the write.
      const sheets = await Promise.all(
        data.exams.map((e) => apiGet<ApiSheet[]>(`/exams/${e.id}/sheets`).catch(() => [] as ApiSheet[])),
      );
      const flat = sheets.flat();
      setData((s) => ({ ...s, sheets: flat, marks: mapSheetMarks(flat) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to save marks.");
      throw error;
    }
  }, [data.sheets, data.exams, toast]);

  /**
   * Re-fetch exams, their sheets and the grade scale — every workflow change
   * (marks saved, sheet submitted/verified/published, scale edited) lands here
   * so the UI always shows the server's current state.
   */
  const reloadExamData = useCallback(async () => {
    const [examPayload, scale] = await Promise.all([
      apiGet<{ items: ApiExam[] }>("/exams?limit=100").catch(() => null),
      apiGet<ApiGradeScale>("/grades").catch(() => null),
    ]);
    const examRows = examPayload?.items ?? [];
    const sheetLists = await Promise.all(
      examRows.map((e) => apiGet<ApiSheet[]>(`/exams/${e.id}/sheets`).catch(() => [] as ApiSheet[])),
    );
    const flat = sheetLists.flat();
    setData((s) => ({
      ...s,
      exams: examRows.map((e) => mapExam(e, flat.filter((sh) => sh.examId === e.id))),
      sheets: flat,
      marks: mapSheetMarks(flat),
      gradeScale: scale === null ? s.gradeScale : (scale.scale?.bands ?? null),
    }));
  }, []);

  const transitionSheet = useCallback(
    async (sheetId: string, status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "PUBLISHED") => {
      try {
        await apiPost(`/exams/sheets/${sheetId}/transition`, { status });
        toast(
          status === "SUBMITTED"
            ? "Marks sheet submitted for verification"
            : status === "VERIFIED"
              ? "Marks sheet verified"
              : status === "PUBLISHED"
                ? "Results published — parents can now see them"
                : "Marks sheet sent back for corrections",
        );
        await reloadExamData();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to update the marks sheet.");
        throw error;
      }
    },
    [reloadExamData, toast],
  );

  const createExam = useCallback(
    async (input: { name: string; examDate: string }) => {
      try {
        await apiPost("/exams", { academicYearId: data.currentYearId, name: input.name, examDate: input.examDate });
        toast("Exam created");
        await reloadExamData();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to create the exam.");
        throw error;
      }
    },
    [data.currentYearId, reloadExamData, toast],
  );

  const createSheet = useCallback(
    async (examId: string, input: { sectionId: string; subjectId: string; maxMarks: number; passMarks: number }) => {
      try {
        await apiPost(`/exams/${examId}/sheets`, input);
        toast("Marks sheet added");
        await reloadExamData();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to add the marks sheet.");
        throw error;
      }
    },
    [reloadExamData, toast],
  );

  const saveGradeScale = useCallback(
    async (input: { name: string; bands: GradeBand[] }) => {
      try {
        await apiPut("/grades", input);
        toast("Grade scale saved");
        await reloadExamData();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to save the grade scale.");
        throw error;
      }
    },
    [reloadExamData, toast],
  );

  const resetGradeScale = useCallback(async () => {
    try {
      await apiDelete("/grades");
      toast("Default grading restored");
      await reloadExamData();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to reset the grade scale.");
      throw error;
    }
  }, [reloadExamData, toast]);

  const promoteStudents = useCallback(
    async (input: {
      fromAcademicYearId: string;
      classId: string;
      sectionId?: string;
      toAcademicYearId: string;
      toClassId: string;
      toSectionId?: string;
    }) => {
      try {
        const result = await apiPost<{ promoted: number; skipped: number; rollAdjusted: number }>(
          "/students/promotions",
          input,
        );
        toast(
          `${result.promoted} student${result.promoted === 1 ? "" : "s"} promoted` +
            (result.skipped > 0 ? `, ${result.skipped} already placed skipped` : ""),
        );
        const payload = await apiGet<{ items: ApiStudent[] }>("/students?limit=100");
        setData((s) => ({ ...s, students: payload.items.map(mapStudent) }));
        return result;
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to promote students.");
        throw error;
      }
    },
    [toast],
  );

  const saveStaff = useCallback(
    async (input: Partial<ApiStaff> & { employeeNumber: string; firstName: string; lastName: string }, id?: string) => {
      try {
        if (id) await apiPatch(`/staff/${id}`, input);
        else await apiPost("/staff", input);
        toast(id ? "Staff record updated" : "Staff record created");
        const list = await apiGet<ApiStaff[]>("/staff");
        setData((s) => ({ ...s, staff: list }));
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to save the staff record.");
        throw error;
      }
    },
    [toast],
  );

  const reloadLeave = useCallback(async () => {
    const path = auth.role === "teacher" ? "/leave/mine" : "/leave";
    const list = await apiGet<ApiLeave[]>(path);
    setData((s) => ({ ...s, leave: list }));
  }, [auth.role]);

  const applyLeave = useCallback(
    async (input: { kind: ApiLeave["kind"]; startDate: string; endDate: string; reason?: string }) => {
      try {
        await apiPost("/leave/mine", input);
        toast("Leave request submitted");
        await reloadLeave();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to submit the leave request.");
        throw error;
      }
    },
    [reloadLeave, toast],
  );

  const recordLeave = useCallback(
    async (input: {
      kind: ApiLeave["kind"];
      startDate: string;
      endDate: string;
      reason?: string;
      teacherId?: string;
      staffId?: string;
      status?: "PENDING" | "APPROVED";
    }) => {
      try {
        await apiPost("/leave", input);
        toast(input.status === "APPROVED" ? "Leave recorded and approved" : "Leave recorded as pending");
        await reloadLeave();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to record the leave.");
        throw error;
      }
    },
    [reloadLeave, toast],
  );

  const decideLeave = useCallback(
    async (id: string, status: "APPROVED" | "REJECTED", note?: string) => {
      try {
        await apiPost(`/leave/${id}/decision`, { status, note: note || null });
        toast(status === "APPROVED" ? "Leave approved" : "Leave rejected");
        await reloadLeave();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to decide on the leave request.");
        throw error;
      }
    },
    [reloadLeave, toast],
  );

  const cancelLeave = useCallback(
    async (id: string) => {
      try {
        await apiPost(`/leave/${id}/cancel`, {});
        toast("Leave request withdrawn");
        await reloadLeave();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to withdraw the leave request.");
        throw error;
      }
    },
    [reloadLeave, toast],
  );

  const reloadPayroll = useCallback(async () => {
    const [structures, runs] = await Promise.all([
      apiGet<ApiSalaryStructure[]>("/payroll/structures"),
      apiGet<ApiPayrollRun[]>("/payroll/runs"),
    ]);
    setData((s) => ({ ...s, salaryStructures: structures, payrollRuns: runs }));
  }, []);

  const saveSalaryStructure = useCallback(
    async (
      input: { teacherId?: string; staffId?: string; base: number; allowances?: number; status?: "ACTIVE" | "INACTIVE" },
      id?: string,
    ) => {
      try {
        if (id) await apiPatch(`/payroll/structures/${id}`, input);
        else await apiPost("/payroll/structures", input);
        toast(id ? "Salary structure updated" : "Salary structure created");
        await reloadPayroll();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to save the salary structure.");
        throw error;
      }
    },
    [reloadPayroll, toast],
  );

  const generatePayrollRun = useCallback(
    async (year: number, month: number, note?: string) => {
      try {
        await apiPost("/payroll/runs", { year, month, note: note || null });
        toast("Payroll run generated");
        await reloadPayroll();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to generate the payroll run.");
        throw error;
      }
    },
    [reloadPayroll, toast],
  );

  const transitionPayrollRun = useCallback(
    async (id: string, status: "POSTED" | "PAID") => {
      try {
        await apiPatch(`/payroll/runs/${id}`, { status });
        toast(status === "POSTED" ? "Payroll run posted — payslips are final" : "Payroll run marked paid");
        await reloadPayroll();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to update the payroll run.");
        throw error;
      }
    },
    [reloadPayroll, toast],
  );

  const regeneratePayrollRun = useCallback(
    async (id: string) => {
      try {
        await apiPost(`/payroll/runs/${id}/regenerate`, {});
        toast("Draft run regenerated from current structures");
        await reloadPayroll();
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to regenerate the payroll run.");
        throw error;
      }
    },
    [reloadPayroll, toast],
  );

  const savePayslipDeduction = useCallback(
    async (id: string, otherDeduction: number) => {
      try {
        await apiPatch(`/payroll/payslips/${id}`, { otherDeduction });
        toast("Payslip adjustment saved");
      } catch (error) {
        toast(error instanceof Error ? error.message : "Unable to save the adjustment.");
        throw error;
      }
    },
    [toast],
  );

  const getPayrollRun = useCallback(async (id: string) => apiGet<ApiPayrollRunDetail>(`/payroll/runs/${id}`), []);

  const addStudent = useCallback(async (s: Omit<Student, "id" | "admNo" | "photoClass">) => {
    try {
      const [firstName, ...rest] = s.name.trim().split(/\s+/);
      const classId = data.apiClasses.find((c) => c.name === s.className)?.id;
      const sectionId = data.apiClasses
        .find((c) => c.name === s.className)
        ?.sections.find((x) => x.name === s.section)?.id;
      await apiPost("/students", {
        admissionNumber: `ADM-${Date.now().toString().slice(-8)}`,
        firstName: firstName ?? "Student",
        lastName: rest.join(" ") || firstName || "Student",
        gender: s.gender === "Female" ? "FEMALE" : s.gender === "Male" ? "MALE" : "OTHER",
        dateOfBirth: s.dob || undefined,
        bloodGroup: s.bloodGroup && s.bloodGroup !== "—" ? s.bloodGroup : undefined,
        phone: s.phone && s.phone !== "—" ? s.phone : undefined,
        address: s.address && s.address !== "—" ? s.address : undefined,
        admissionDate: s.admissionDate || undefined,
        status: "ACTIVE",
        enrollment:
          classId && sectionId && data.currentYearId
            ? { academicYearId: data.currentYearId, classId, sectionId, rollNumber: String(s.roll || undefined) }
            : undefined,
      });
      toast("Student record created");
      const payload = await apiGet<{ items: ApiStudent[] }>("/students?limit=100");
      setData((st) => ({ ...st, students: payload.items.map(mapStudent) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to create student.");
      throw error;
    }
  }, [data.apiClasses, data.currentYearId, toast]);

  const decideApplication = useCallback(async (id: string, status: Application["status"]) => {
    try {
      await apiPost(`/admissions/${id}/transition`, { status: applicationTransition[status] });
      toast(`Application marked ${status}`);
      const payload = await apiGet<{ items: Parameters<typeof mapApplication>[0][] }>("/admissions?limit=100");
      setData((s) => ({ ...s, apps: payload.items.map(mapApplication) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update application.");
      throw error;
    }
  }, [toast]);

  const addPayment = useCallback(async (
    invoiceId: string,
    p: { amount: number; method: string; receiptNumber?: string },
  ) => {
    try {
      const methodMap: Record<string, string> = {
        Cash: "CASH", UPI: "UPI", Card: "CARD", "Bank Transfer": "BANK_TRANSFER",
      };
      await apiPost(`/fees/invoices/${invoiceId}/payments`, {
        amount: p.amount,
        method: methodMap[p.method] ?? "CASH",
        receiptNumber: p.receiptNumber || undefined,
      });
      toast("Payment recorded & receipt generated");
      const payload = await apiGet<{ items: Parameters<typeof mapInvoice>[0][] }>("/fees/invoices?limit=100");
      setData((s) => ({ ...s, payments: payload.items.map(mapInvoice) }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to record payment.");
      throw error;
    }
  }, [toast]);

  const assignClassTeacher = useCallback(async (teacherId: string, row: ClassRow) => {
    try {
      const cls = data.apiClasses.find((c) => c.name === row.className);
      const sectionId = row.section
        ? cls?.sections.find((s) => s.name === row.section)?.id
        : cls?.id;
      if (!cls || !sectionId || !data.currentYearId) throw new Error("Class not found.");
      // the class's first subject — assignments are keyed by subject
      const subjectId = data.subjects[0]?.id;
      if (!subjectId) throw new Error("No subject configured for this school.");

      // replace: stand the previous class teacher down first
      const current = (await apiGet<ApiTeacher[]>("/teachers")).find((t) =>
        (t.assignments ?? []).some(
          (a) => a.isClassTeacher && a.status === "ACTIVE" && a.section?.id === sectionId,
        ),
      );
      if (current) {
        const stale = (current.assignments ?? []).find(
          (a) => a.isClassTeacher && a.status === "ACTIVE" && a.section?.id === sectionId,
        );
        if (stale) await apiPatch(`/teachers/assignments/${stale.id}`, { status: "INACTIVE" });
      }
      await apiPost(`/teachers/${teacherId}/assignments`, {
        academicYearId: data.currentYearId,
        classId: cls.id,
        sectionId,
        subjectId,
        isClassTeacher: true,
      });
      const teacherName = data.teachers.find((t) => t.id === teacherId)?.name ?? "Teacher";
      toast(`${teacherName} assigned to ${classLabel(row.className, row.section)} · notification sent`);
      const list = await apiGet<ApiTeacher[]>("/teachers");
      setData((s) => ({ ...s, teachers: list.map(mapTeacher) }));
      const setup = await apiGet<ApiSchool>("/academics/setup");
      setData((s) => ({
        ...s,
        classes: mapClassRows(setup.classes, classTeacherNames(list)),
      }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to assign class teacher.");
      throw error;
    }
  }, [data.apiClasses, data.currentYearId, data.subjects, data.teachers, toast]);

  /* ------------------------- finance vault + profile ------------------------- */

  /** Exchanges the shared vault password for a token; returns an error message (null = ok). */
  const unlockVault = useCallback(async (password: string): Promise<string | null> => {
    try {
      const session = await apiPost<{ vaultToken: string; expiresAt: string }>("/auth/vault", { password });
      setVaultToken(session.vaultToken);
      setFinanceLocked(false);
      await refresh();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "Unable to unlock the finance vault.";
    }
  }, [refresh]);

  /** Maintain your own profile (display name + phone). Returns an error message (null = ok). */
  const updateProfile = useCallback(async (patch: { displayName?: string; phone?: string }): Promise<string | null> => {
    try {
      const updated = await apiPatch<{ displayName: string | null; phone: string | null }>("/auth/me", patch);
      setAuth((a) =>
        a.identity
          ? { ...a, identity: { ...a.identity, displayName: updated.displayName, phone: updated.phone } }
          : a,
      );
      toast("Profile updated");
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "Unable to update profile.";
    }
  }, [toast]);

  /* ------------------------- value ------------------------- */

  const value = useMemo<Ctx>(() => {
    const role = auth.role;
    return {
      role,
      authStatus: auth.status,
      authError: auth.error,
      identity: auth.identity,
      signIn: async (email, password) => {
        if (isAuthConfigured) {
          const supabase = getSupabaseClient();
          const { data: result, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error || !result.session) throw new Error(error?.message ?? "Unable to sign in.");
          await loadIdentity(result.session.access_token);
          return;
        }
        // Dev mode: the backend validates the shared password and issues the
        // token; /auth/me then loads the real account and role as usual.
        const accessToken = await devSignIn(email, password);
        localStorage.setItem(DEV_TOKEN_KEY, accessToken);
        try {
          await loadIdentity(accessToken);
        } catch (identityError) {
          localStorage.removeItem(DEV_TOKEN_KEY);
          setAccessToken(null);
          throw identityError;
        }
      },
      logout: async () => {
        if (isAuthConfigured) await getSupabaseClient().auth.signOut();
        else localStorage.removeItem(DEV_TOKEN_KEY);
        setAccessToken(null);
        loadingFor.current = null;
        setFinanceLocked(false);
        setData(emptyData());
        setAuth({ status: "unauthenticated", role: null, identity: null, error: null });
      },

      dataStatus: data.status,
      dataError: data.error,
      refresh,
      school: data.school,
      students: data.students,
      teachers: data.teachers,
      staff: data.staff,
      leave: data.leave,
      salaryStructures: data.salaryStructures,
      payrollRuns: data.payrollRuns,
      classes: data.classes,
      apiClasses: data.apiClasses,
      currentYearId: data.currentYearId,
      academicYears: data.academicYears,
      gradeScale: data.gradeScale,
      subjects: data.subjects,
      exams: data.exams,
      marks: data.marks,
      sheets: data.sheets,
      attendance: data.attendance,
      payments: data.payments,
      feeStructures: data.feeStructures,
      notices: data.notices,
      notifications: data.notifications,
      apps: data.apps,
      children: data.children,

      financeLocked,
      unlockVault,
      updateProfile,

      publishNotice,
      toggleNotifRead,
      markAllNotifsRead,
      saveAttendance,
      saveMarks,
      transitionSheet,
      createExam,
      createSheet,
      saveGradeScale,
      resetGradeScale,
      promoteStudents,
      saveStaff,
      applyLeave,
      recordLeave,
      decideLeave,
      cancelLeave,
      saveSalaryStructure,
      generatePayrollRun,
      transitionPayrollRun,
      regeneratePayrollRun,
      savePayslipDeduction,
      getPayrollRun,
      addStudent,
      decideApplication,
      addPayment,
      assignClassTeacher,

      toasts,
      toast,
      reset: () => {
        loadingFor.current = null;
        setData(emptyData());
      },
    };
  }, [
    auth, data, refresh, toasts, toast, loadIdentity, financeLocked, unlockVault, updateProfile,
    publishNotice, toggleNotifRead, markAllNotifsRead, saveAttendance,
    saveMarks, transitionSheet, createExam, createSheet, saveGradeScale, resetGradeScale,
    promoteStudents, addStudent, decideApplication, addPayment, assignClassTeacher,
  ]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp must be used inside AppProvider");
  return c;
}

/* ------------------------- teacher loading ------------------------- */

/** roster of every assigned section, flattened into context students */
async function loadTeacherRosters(
  me: ApiTeacher | undefined,
  setup: ApiSchool,
  academicYearId: string,
): Promise<Student[]> {
  if (!me || !academicYearId) return [];
  const sections = [...new Set((me.assignments ?? []).filter((a) => a.status === "ACTIVE").map((a) => a.sectionId))];
  const rosters = await Promise.all(
    sections.map((sectionId) =>
      apiGet<{
        students: { id: string; admissionNumber: string; fullName: string; rollNumber?: string | null }[];
      }>(`/attendance/roster?sectionId=${sectionId}&academicYearId=${academicYearId}`).catch(() => null),
    ),
  );
  const rows: Student[] = [];
  rosters.forEach((roster, i) => {
    if (!roster) return;
    const assignment = (me.assignments ?? []).find((a) => a.sectionId === sections[i]);
    const cls = setup.classes.find((c) => c.id === assignment?.classId);
    const section = cls?.sections.find((s) => s.id === sections[i]);
    for (const s of roster.students) {
      rows.push({
        id: s.id,
        admNo: s.admissionNumber,
        name: s.fullName,
        className: cls?.name ?? "",
        section: section?.name ?? "",
        roll: Number(s.rollNumber ?? 0) || 0,
        gender: "Other",
        dob: "",
        bloodGroup: "—",
        phone: "—",
        address: "—",
        parentName: "—",
        parentPhone: "—",
        parentEmail: "—",
        admissionDate: "",
        status: "Active",
        photoClass: 1,
      });
    }
  });
  return rows;
}

/** attendance history for the teacher's own sections */
async function loadTeacherSessions(
  me: ApiTeacher | undefined,
  academicYearId: string,
): Promise<AttendanceRow[]> {
  if (!me || !academicYearId) return [];
  const sections = [...new Set((me.assignments ?? []).map((a) => a.sectionId))];
  const lists = await Promise.all(
    sections.map((id) =>
      apiGet<{ items: Parameters<typeof mapSessions>[0] }>(
        `/attendance/sessions?sectionId=${id}&academicYearId=${academicYearId}&limit=100`,
      ).catch(() => ({ items: [] as Parameters<typeof mapSessions>[0] })),
    ),
  );
  return mapSessions(lists.flatMap((l) => l.items));
}

/* local structural types for fee payloads (kept out of mappers) */
type ApiInvoiceLike = Parameters<typeof mapInvoice>[0];
type ApiStructureLike = {
  id: string;
  name: string;
  class?: { id: string; name: string };
  items?: { id: string; label: string; amount: string }[];
};
