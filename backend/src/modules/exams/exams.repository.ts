import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";

const sheetInclude = {
  exam: { select: { id: true, name: true, academicYearId: true, examDate: true, status: true } },
  section: { select: { id: true, name: true, classId: true, class: { select: { id: true, name: true } } } },
  subject: { select: { id: true, code: true, name: true } },
  marks: {
    orderBy: { student: { lastName: "asc" as const } },
    include: {
      student: {
        select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true },
      },
    },
  },
} satisfies Prisma.ExamSheetInclude;

const examInclude = {
  academicYear: { select: { id: true, name: true } },
  term: { select: { id: true, name: true } },
} satisfies Prisma.ExamInclude;

export async function listExams(
  schoolId: string,
  filter: { academicYearId?: string; q?: string; status?: string; page: number; limit: number },
) {
  const where: Prisma.ExamWhereInput = {
    schoolId,
    ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
    ...(filter.status ? { status: filter.status as never } : {}),
    ...(filter.q ? { name: { contains: filter.q, mode: "insensitive" as const } } : {}),
  };
  const [rows, total] = await Promise.all([
    getPrisma().exam.findMany({
      where,
      orderBy: [{ academicYear: { startDate: "desc" } }, { name: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: { ...examInclude, _count: { select: { sheets: true } } },
    }),
    getPrisma().exam.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export function getExam(schoolId: string, id: string) {
  return getPrisma().exam.findFirst({ where: { id, schoolId }, include: examInclude });
}

export function findExamByName(schoolId: string, academicYearId: string, name: string) {
  return getPrisma().exam.findFirst({ where: { schoolId, academicYearId, name } });
}

export function listSheets(schoolId: string, examId: string, filter: { status?: string; sectionId?: string; subjectId?: string }) {
  return getPrisma().examSheet.findMany({
    where: {
      schoolId,
      examId,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
      ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
    },
    orderBy: [{ section: { name: "asc" } }, { subject: { name: "asc" } }],
    include: sheetInclude,
  });
}

export function getSheet(schoolId: string, id: string) {
  return getPrisma().examSheet.findFirst({ where: { id, schoolId }, include: sheetInclude });
}

export function findSheetByKey(
  schoolId: string,
  keys: { examId: string; sectionId: string; subjectId: string },
) {
  return getPrisma().examSheet.findFirst({ where: { schoolId, ...keys }, include: sheetInclude });
}

export function getSection(schoolId: string, id: string) {
  return getPrisma().section.findFirst({ where: { id, schoolId }, select: { id: true, classId: true, name: true } });
}

export function getSubject(schoolId: string, id: string) {
  return getPrisma().subject.findFirst({ where: { id, schoolId }, select: { id: true, name: true } });
}

export function getClassSubject(schoolId: string, academicYearId: string, classId: string, subjectId: string) {
  return getPrisma().classSubject.findFirst({ where: { schoolId, academicYearId, classId, subjectId } });
}

/** Active teacher assignments for scope decisions; nothing else is collected. */
export function findTeacherAssignments(schoolId: string, userId: string) {
  return getPrisma()
    .teacher.findFirst({ where: { schoolId, userId }, select: { id: true } })
    .then(async (teacher) => {
      if (!teacher) return [];
      const assignments = await getPrisma().teacherAssignment.findMany({
        where: { schoolId, teacherId: teacher.id, status: "ACTIVE" },
        select: { academicYearId: true, sectionId: true, subjectId: true },
      });
      return assignments;
    });
}

/** Students whose active placement is this section for the exam's year. */
export function findSectionRoster(schoolId: string, sectionId: string, academicYearId: string) {
  return getPrisma().student.findMany({
    where: { schoolId, status: "ACTIVE", enrollments: { some: { status: "ACTIVE", sectionId, academicYearId } } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true },
  });
}

export function getAcademicYear(schoolId: string, id: string) {
  return getPrisma().academicYear.findFirst({ where: { id, schoolId } });
}

export function getTerm(schoolId: string, id: string) {
  return getPrisma().term.findFirst({ where: { id, schoolId } });
}

/** A guardian's children, resolved only through GuardianStudent. */
export function findGuardianIds(schoolId: string, actor: { id: string; email: string }) {
  return getPrisma()
    .guardian.findMany({ where: { schoolId, OR: [{ userId: actor.id }, { email: actor.email }] }, select: { id: true } })
    .then(async (guardians) => {
      if (guardians.length === 0) return [] as string[];
      const links = await getPrisma().guardianStudent.findMany({
        where: { schoolId, guardianId: { in: guardians.map(({ id }) => id) } },
        select: { studentId: true },
      });
      return [...new Set(links.map(({ studentId }) => studentId))];
    });
}

/**
 * Published results for a set of students: only sheets whose status reached
 * PUBLISHED are ever returned to a parent.
 */
export function findPublishedResults(schoolId: string, studentIds: string[]) {
  if (studentIds.length === 0) return [];
  return getPrisma().examMark.findMany({
    where: {
      schoolId,
      studentId: { in: studentIds },
      sheet: { status: "PUBLISHED" },
    },
    orderBy: [{ sheet: { exam: { name: "asc" } } }, { student: { lastName: "asc" } }],
    include: {
      sheet: {
        select: {
          id: true,
          maxMarks: true,
          passMarks: true,
          status: true,
          publishedAt: true,
          subject: { select: { id: true, code: true, name: true } },
          section: { select: { id: true, name: true } },
          exam: { select: { id: true, name: true, examDate: true, academicYear: { select: { name: true } } } },
        },
      },
      student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true } },
    },
  });
}

/* ------------------------------ grade scale ------------------------------ */

/** The school's active scale with bands highest-first; null means "use the default". */
export function findActiveGradeScale(schoolId: string) {
  return getPrisma().gradeScale.findFirst({
    where: { schoolId, isActive: true },
    include: { bands: { orderBy: { minPercent: "desc" } } },
  });
}

/** Replacing the scale removes the old one first, so only one can ever be active. */
export async function replaceGradeScale(
  schoolId: string,
  input: { name: string; bands: { label: string; minPercent: number; gpa?: number | null }[] },
) {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.gradeScale.deleteMany({ where: { schoolId } });
    return tx.gradeScale.create({
      data: {
        schoolId,
        name: input.name,
        bands: {
          create: input.bands.map((band, index) => ({
            label: band.label,
            minPercent: band.minPercent,
            gpa: band.gpa ?? null,
            sortOrder: index,
          })),
        },
      },
      include: { bands: { orderBy: { minPercent: "desc" } } },
    });
  });
}

export async function deleteGradeScale(schoolId: string) {
  const existing = await getPrisma().gradeScale.findFirst({ where: { schoolId, isActive: true } });
  if (!existing) return false;
  await getPrisma().gradeScale.delete({ where: { id: existing.id } });
  return true;
}
