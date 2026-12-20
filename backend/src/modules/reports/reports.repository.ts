import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

export function findStudents(
  schoolId: string,
  filter: { classId?: string; sectionId?: string; academicYearId?: string; status?: string },
) {
  return getPrisma().student.findMany({
    where: {
      schoolId,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.academicYearId || filter.classId || filter.sectionId
        ? {
            enrollments: {
              some: {
                status: "ACTIVE",
                ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
                ...(filter.classId ? { classId: filter.classId } : {}),
                ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
              },
            },
          }
        : {}),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: {
      enrollments: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          academicYear: { select: { name: true } },
          class: { select: { name: true } },
          section: { select: { name: true } },
        },
      },
    },
  });
}

/**
 * Attendance counts per student for a window: one grouped pass over the
 * records rather than a query per student.
 */
export async function findAttendanceSummary(
  schoolId: string,
  filter: { academicYearId: string; sectionId?: string; classId?: string; from: Date; to: Date },
) {
  const records = await getPrisma().attendanceRecord.findMany({
    where: {
      schoolId,
      session: {
        academicYearId: filter.academicYearId,
        ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
        ...(filter.classId ? { classId: filter.classId } : {}),
        date: { gte: filter.from, lte: filter.to },
      },
    },
    select: { studentId: true, status: true },
  });

  const students = await getPrisma().student.findMany({
    where: { schoolId, status: "ACTIVE" },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      admissionNumber: true,
      firstName: true,
      middleName: true,
      lastName: true,
      enrollments: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { class: { select: { name: true } }, section: { select: { name: true } } },
      },
    },
  });

  const counts = new Map<string, { present: number; absent: number; late: number; excused: number; total: number }>();
  for (const record of records) {
    const entry = counts.get(record.studentId) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
    entry.total += 1;
    if (record.status === "PRESENT") entry.present += 1;
    else if (record.status === "ABSENT") entry.absent += 1;
    else if (record.status === "LATE") entry.late += 1;
    else entry.excused += 1;
    counts.set(record.studentId, entry);
  }

  // Students with no register in the window still appear, with zero counts.
  const relevant = students.filter((student) => counts.has(student.id) || filter.sectionId || filter.classId);
  return { students: relevant, counts };
}

export async function findInvoices(
  schoolId: string,
  filter: { academicYearId?: string },
  limit = 5000,
) {
  const invoices = await getPrisma().invoice.findMany({
    where: { schoolId, ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}) },
    orderBy: { dueDate: "asc" },
    take: limit,
    include: {
      student: { select: { firstName: true, middleName: true, lastName: true, admissionNumber: true } },
      items: { select: { amount: true } },
      payments: { select: { amount: true } },
    },
  });
  return invoices;
}

export function findExam(schoolId: string, examId: string) {
  return getPrisma().exam.findFirst({ where: { id: examId, schoolId }, select: { id: true, name: true } });
}

/** Only PUBLISHED sheets ever reach an export. */
export async function findPublishedResults(
  schoolId: string,
  examId: string,
  filter: { sectionId?: string },
  limit = 5000,
) {
  const marks = await getPrisma().examMark.findMany({
    where: {
      schoolId,
      sheet: {
        examId,
        status: "PUBLISHED",
        ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
      },
    },
    orderBy: [{ sheet: { section: { name: "asc" } } }, { student: { lastName: "asc" } }],
    take: limit,
    include: {
      sheet: {
        select: {
          maxMarks: true,
          passMarks: true,
          publishedAt: true,
          section: { select: { name: true } },
          subject: { select: { code: true, name: true } },
        },
      },
      student: {
        select: { admissionNumber: true, firstName: true, middleName: true, lastName: true },
      },
    },
  });
  return marks;
}
