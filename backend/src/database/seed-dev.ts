/**
 * Local development accounts for the role-based login. Run after
 * `npm run prisma:seed`:
 *
 *   npm run seed:dev
 *
 * Creates three ACTIVE ERP users (ADMIN / TEACHER / PARENT), a teacher with
 * live class assignments, four enrolled students, and two guardians so every
 * portal has real, scoped data to show. Fully idempotent: every row is
 * upserted on a natural key, so re-running never duplicates anything.
 *
 * These accounts are provisioned directly in the database (authUserId is a
 * local marker, not a Supabase Auth user) and only accept the shared
 * DEV_LOGIN_PASSWORD through POST /api/v1/auth/dev-login while
 * ALLOW_DEV_LOGIN=true. They are never valid in production.
 */
import { getPrisma } from "../config/database.js";

async function main() {
  const prisma = getPrisma();

  const school = await prisma.school.findFirst({ where: { code: "NHATC" } });
  if (!school) throw new Error("School catalogue missing — run `npm run prisma:seed` first.");
  const schoolId = school.id;
  const year = await prisma.academicYear.findFirst({ where: { schoolId: school.id, isCurrent: true } });
  if (!year) throw new Error("No current academic year — run `npm run prisma:seed` first.");

  const klass = await prisma.schoolClass.findFirst({
    where: { schoolId: school.id, name: "5th", status: "ACTIVE" },
  });
  if (!klass) throw new Error("Class 5th missing — run `npm run prisma:seed` first.");
  const sections = await prisma.section.findMany({
    where: { classId: klass.id, status: "ACTIVE" },
    orderBy: { name: "asc" },
  });
  const [sectionA, sectionB] = sections;
  if (!sectionA) throw new Error("Sections missing — run `npm run prisma:seed` first.");
  const subject = await prisma.subject.findFirst({
    where: { schoolId: school.id, code: "MAT" },
  });
  if (!subject) throw new Error("Subject MAT missing — run `npm run prisma:seed` first.");

  /* --------------------------------- users -------------------------------- */

  const accounts = [
    { role: "ADMIN", authUserId: "dev-admin", email: "admin@school.edu", displayName: "Vandana Rao" },
    { role: "TEACHER", authUserId: "dev-teacher", email: "teacher@school.edu", displayName: "Anjali Deshpande" },
    { role: "PARENT", authUserId: "dev-parent", email: "parent@school.edu", displayName: "Sunil Kulkarni" },
  ] as const;

  const users = new Map<string, { id: string }>();
  for (const account of accounts) {
    const user = await prisma.user.upsert({
      where: { schoolId_email: { schoolId: school.id, email: account.email } },
      update: { status: "ACTIVE", displayName: account.displayName },
      create: {
        schoolId: school.id,
        authUserId: account.authUserId,
        email: account.email,
        displayName: account.displayName,
        status: "ACTIVE",
      },
    });
    const role = await prisma.role.upsert({
      where: { key: account.role },
      update: {},
      create: { key: account.role, name: account.role },
    });
    await prisma.userRole.createMany({
      data: [{ userId: user.id, roleId: role.id }],
      skipDuplicates: true,
    });
    users.set(account.role, user);
  }
  const adminUser = users.get("ADMIN")!;
  const teacherUser = users.get("TEACHER")!;
  const parentUser = users.get("PARENT")!;

  /* -------------------------- teacher + assignments ------------------------ */

  let teacher = await prisma.teacher.findFirst({ where: { schoolId: school.id, userId: teacherUser.id } });
  if (!teacher) {
    let sequence = 1;
    let employeeNumber = `EMP-${String(sequence).padStart(4, "0")}`;
    while (await prisma.teacher.findFirst({ where: { schoolId: school.id, employeeNumber } })) {
      sequence += 1;
      employeeNumber = `EMP-${String(sequence).padStart(4, "0")}`;
    }
    teacher = await prisma.teacher.create({
      data: {
        schoolId: school.id,
        userId: teacherUser.id,
        employeeNumber,
        firstName: "Anjali",
        lastName: "Deshpande",
        email: "teacher@school.edu",
        designation: "Subject Teacher",
        status: "ACTIVE",
      },
    });
  }

  const assignmentTargets = [
    { sectionId: sectionA.id, isClassTeacher: true },
    ...(sectionB ? [{ sectionId: sectionB.id, isClassTeacher: false }] : []),
  ];
  for (const target of assignmentTargets) {
    await prisma.teacherAssignment.upsert({
      where: {
        teacherId_academicYearId_classId_sectionId_subjectId: {
          teacherId: teacher.id,
          academicYearId: year.id,
          classId: klass.id,
          sectionId: target.sectionId,
          subjectId: subject.id,
        },
      },
      update: { status: "ACTIVE", isClassTeacher: target.isClassTeacher },
      create: {
        schoolId: school.id,
        teacherId: teacher.id,
        academicYearId: year.id,
        classId: klass.id,
        sectionId: target.sectionId,
        subjectId: subject.id,
        isClassTeacher: target.isClassTeacher,
        status: "ACTIVE",
      },
    });
  }

  /* --------------------------- students + rolls ---------------------------- */

  const studentRows = [
    { admissionNumber: "ADM-2401", firstName: "Aarav", lastName: "Sharma", gender: "MALE" as const, roll: "1" },
    { admissionNumber: "ADM-2402", firstName: "Diya", lastName: "Patel", gender: "FEMALE" as const, roll: "2" },
    { admissionNumber: "ADM-2403", firstName: "Rohan", lastName: "Verma", gender: "MALE" as const, roll: "3" },
    { admissionNumber: "ADM-2404", firstName: "Meera", lastName: "Verma", gender: "FEMALE" as const, roll: "4" },
  ];

  const students = new Map<string, { id: string }>();
  for (const row of studentRows) {
    const student = await prisma.student.upsert({
      where: { schoolId_admissionNumber: { schoolId: school.id, admissionNumber: row.admissionNumber } },
      update: { status: "ACTIVE" },
      create: {
        schoolId: school.id,
        admissionNumber: row.admissionNumber,
        firstName: row.firstName,
        lastName: row.lastName,
        gender: row.gender,
        admissionDate: new Date("2026-04-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    await prisma.enrollment.upsert({
      where: { academicYearId_studentId: { academicYearId: year.id, studentId: student.id } },
      update: { status: "ACTIVE", rollNumber: row.roll },
      create: {
        schoolId: school.id,
        studentId: student.id,
        academicYearId: year.id,
        classId: klass.id,
        sectionId: sectionA.id,
        rollNumber: row.roll,
        status: "ACTIVE",
      },
    });
    students.set(row.admissionNumber, student);
  }

  /* ------------------------------ guardians ------------------------------- */

  async function upsertGuardian(
    match: { userId?: string; email?: string },
    data: { firstName: string; lastName: string; email?: string; phone: string },
  ) {
    const existing = await prisma.guardian.findFirst({
      where: { schoolId, OR: [ ...(match.userId ? [{ userId: match.userId }] : []), ...(match.email ? [{ email: match.email }] : []) ] },
    });
    if (existing) return existing;
    return prisma.guardian.create({
      data: {
        schoolId,
        userId: match.userId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        status: "ACTIVE",
      },
    });
  }

  const parentGuardian = await upsertGuardian(
    { userId: parentUser.id, email: "parent@school.edu" },
    { firstName: "Sunil", lastName: "Kulkarni", email: "parent@school.edu", phone: "+91-9876500001" },
  );
  const otherGuardian = await upsertGuardian(
    {},
    { firstName: "Neha", lastName: "Verma", phone: "+91-9876500002" },
  );

  const links = [
    { guardian: parentGuardian, admissionNumber: "ADM-2401", relationship: "FATHER" as const, isPrimary: true },
    { guardian: parentGuardian, admissionNumber: "ADM-2402", relationship: "FATHER" as const, isPrimary: false },
    { guardian: otherGuardian, admissionNumber: "ADM-2403", relationship: "MOTHER" as const, isPrimary: true },
    { guardian: otherGuardian, admissionNumber: "ADM-2404", relationship: "MOTHER" as const, isPrimary: false },
  ];
  for (const link of links) {
    const student = students.get(link.admissionNumber)!;
    await prisma.guardianStudent.upsert({
      where: { guardianId_studentId: { guardianId: link.guardian.id, studentId: student.id } },
      update: { relationship: link.relationship },
      create: {
        schoolId: school.id,
        guardianId: link.guardian.id,
        studentId: student.id,
        relationship: link.relationship,
        isPrimary: link.isPrimary,
      },
    });
  }

  const password = process.env.DEV_LOGIN_PASSWORD ?? "(not set — add DEV_LOGIN_PASSWORD to backend/.env)";
  console.log("Dev login accounts ready. Sign in at http://localhost:5173/login");
  console.log("");
  console.log(`  password (all three): ${password}`);
  console.log("");
  console.log("  ADMIN   admin@school.edu    Vandana Rao        — full school overview");
  console.log(`  TEACHER teacher@school.edu   Anjali Deshpande   — 5th ${sectionA.name}${sectionB ? ` & ${sectionB.name}` : ""} · ${subject.name}`);
  console.log("  PARENT  parent@school.edu    Sunil Kulkarni     — Aarav & Diya Sharma/Patel");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Dev seed failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
