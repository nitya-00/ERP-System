import type { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { AuthenticatedUser } from "../../common/types/auth.js";
import { gradeFor } from "../exams/exams.scope.js";
import { balanceDue, invoiceState } from "../fees/fees.scope.js";
import * as repo from "./reports.repository.js";
import { defaulters, reportFilename, toCsv, type ReportColumn, type ReportRow } from "./reports.scope.js";
import type {
  attendanceReportQuerySchema,
  feesReportQuerySchema,
  resultsReportQuerySchema,
  studentsReportQuerySchema,
} from "./reports.schema.js";

type Actor = AuthenticatedUser;
type StudentsQuery = z.infer<typeof studentsReportQuerySchema>;
type AttendanceQuery = z.infer<typeof attendanceReportQuerySchema>;
type FeesQuery = z.infer<typeof feesReportQuerySchema>;
type ResultsQuery = z.infer<typeof resultsReportQuerySchema>;

export type Report = { filename: string; csv: string };

const fullName = (person: { firstName: string; middleName: string | null; lastName: string }) =>
  [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ");

function render(columns: ReportColumn[], rows: ReportRow[], name: string): Report {
  return { filename: reportFilename(name), csv: toCsv(columns, rows) };
}

/* -------------------------------- students -------------------------------- */

export async function studentsReport(actor: Actor, query: StudentsQuery): Promise<Report> {
  const students = await repo.findStudents(actor.schoolId, query);
  const columns: ReportColumn[] = [
    { header: "Admission No", key: "admissionNumber" },
    { header: "Name", key: "name" },
    { header: "Gender", key: "gender" },
    { header: "Date of Birth", key: "dateOfBirth" },
    { header: "Class", key: "className" },
    { header: "Section", key: "sectionName" },
    { header: "Roll No", key: "rollNumber" },
    { header: "Academic Year", key: "academicYear" },
    { header: "Status", key: "status" },
    { header: "Phone", key: "phone" },
  ];
  const rows = students.map((student) => {
    const enrollment = student.enrollments[0];
    return {
      admissionNumber: student.admissionNumber,
      name: fullName(student),
      gender: student.gender ?? "",
      dateOfBirth: student.dateOfBirth,
      className: enrollment?.class.name ?? "",
      sectionName: enrollment?.section.name ?? "",
      rollNumber: enrollment?.rollNumber ?? "",
      academicYear: enrollment?.academicYear.name ?? "",
      status: student.status,
      phone: student.phone ?? "",
    };
  });
  return render(columns, rows, "students");
}

/* ------------------------------- attendance ------------------------------- */

export async function attendanceReport(actor: Actor, query: AttendanceQuery): Promise<Report> {
  if (query.to < query.from) {
    throw new AppError("VALIDATION_ERROR", "The end date must be on or after the start date.", 400);
  }
  const { students, counts } = await repo.findAttendanceSummary(actor.schoolId, query);
  const columns: ReportColumn[] = [
    { header: "Admission No", key: "admissionNumber" },
    { header: "Name", key: "name" },
    { header: "Class", key: "className" },
    { header: "Section", key: "sectionName" },
    { header: "Registers Marked", key: "total" },
    { header: "Present", key: "present" },
    { header: "Late", key: "late" },
    { header: "Absent", key: "absent" },
    { header: "Excused", key: "excused" },
    { header: "Attendance %", key: "percentage" },
  ];
  const rows = students.map((student) => {
    const entry = counts.get(student.id) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
    const attendance = entry.total === 0 ? 0 : Math.round(((entry.present + entry.late) / entry.total) * 1000) / 10;
    return {
      admissionNumber: student.admissionNumber,
      name: fullName(student),
      className: student.enrollments[0]?.class.name ?? "",
      sectionName: student.enrollments[0]?.section.name ?? "",
      ...entry,
      percentage: attendance,
    };
  });
  return render(columns, rows, "attendance");
}

/* ---------------------------------- fees ---------------------------------- */

const toNumber = (value: unknown): number => (value === null ? 0 : Number(value));

export async function feesReport(actor: Actor, query: FeesQuery): Promise<Report> {
  const invoices = await repo.findInvoices(actor.schoolId, query);
  const now = new Date();
  const shaped = invoices.map((invoice) => {
    const total = invoice.items.reduce((sum, item) => sum + toNumber(item.amount), 0);
    const paid = invoice.payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0);
    const amounts = { total: Math.round(total * 100) / 100, paid: Math.round(paid * 100) / 100, dueDate: invoice.dueDate };
    return {
      invoiceNumber: invoice.invoiceNumber,
      studentName: fullName(invoice.student),
      admissionNumber: invoice.student.admissionNumber,
      dueDate: invoice.dueDate,
      total: amounts.total,
      paid: amounts.paid,
      balance: balanceDue(amounts),
      state: invoiceState(amounts, now),
    };
  });

  if (query.view === "defaulters") {
    const columns: ReportColumn[] = [
      { header: "Invoice", key: "invoiceNumber" },
      { header: "Student", key: "studentName" },
      { header: "Admission No", key: "admissionNumber" },
      { header: "Due Date", key: "dueDate" },
      { header: "Total", key: "total" },
      { header: "Paid", key: "paid" },
      { header: "Balance", key: "balance" },
      { header: "Days Overdue", key: "daysOverdue" },
    ];
    return render(columns, defaulters(shaped, now) as unknown as ReportRow[], "fee-defaulters");
  }

  const columns: ReportColumn[] = [
    { header: "Invoice", key: "invoiceNumber" },
    { header: "Student", key: "studentName" },
    { header: "Admission No", key: "admissionNumber" },
    { header: "Due Date", key: "dueDate" },
    { header: "Total", key: "total" },
    { header: "Paid", key: "paid" },
    { header: "Balance", key: "balance" },
    { header: "State", key: "state" },
  ];
  return render(columns, shaped, "invoices");
}

/* -------------------------------- results --------------------------------- */

export async function resultsReport(actor: Actor, query: ResultsQuery): Promise<Report> {
  const exam = await repo.findExam(actor.schoolId, query.examId);
  if (!exam) throw new AppError("NOT_FOUND", "Exam was not found in your school.", 404);

  const marks = await repo.findPublishedResults(actor.schoolId, query.examId, query);
  const columns: ReportColumn[] = [
    { header: "Admission No", key: "admissionNumber" },
    { header: "Name", key: "name" },
    { header: "Section", key: "sectionName" },
    { header: "Subject", key: "subjectName" },
    { header: "Marks", key: "marksObtained" },
    { header: "Max", key: "maxMarks" },
    { header: "Percentage", key: "percentage" },
    { header: "Grade", key: "grade" },
    { header: "Result", key: "outcome" },
  ];
  const rows = marks.map((mark) => {
    const obtained = mark.marksObtained === null ? null : Number(mark.marksObtained);
    const grade = gradeFor(obtained, mark.sheet.maxMarks, mark.sheet.passMarks);
    return {
      admissionNumber: mark.student.admissionNumber,
      name: fullName(mark.student),
      sectionName: mark.sheet.section.name,
      subjectName: `${mark.sheet.subject.code} ${mark.sheet.subject.name}`,
      marksObtained: obtained,
      maxMarks: mark.sheet.maxMarks,
      percentage: grade?.percentage ?? "",
      grade: grade?.grade ?? "",
      outcome: grade === null ? "NOT ENTERED" : grade.passed ? "PASS" : "FAIL",
    };
  });
  return render(columns, rows, `results-${exam.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`);
}
