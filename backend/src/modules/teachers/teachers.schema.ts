import { AssignmentStatus, TeacherStatus } from "@prisma/client";
import { z } from "zod";

const id = z.string().cuid();
const shortText = (max: number) => z.string().trim().min(1).max(max);

/** Empty strings from forms become null so the database never stores blank contact data. */
const nullableString = (schema: z.ZodType<string>) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable().optional());

const optionalText = (max: number) => nullableString(z.string().trim().max(max));

const email = z.string().trim().toLowerCase().email().max(200);
const phone = z.string().trim().regex(/^\+?[0-9][0-9 -]{6,17}$/, "Enter a valid phone number.");

const teacherFields = {
  employeeNumber: shortText(30),
  firstName: shortText(60),
  middleName: optionalText(60),
  lastName: shortText(60),
  email: nullableString(email),
  phone: nullableString(phone),
  department: optionalText(80),
  designation: optionalText(80),
  qualification: optionalText(120),
  joinDate: z.coerce.date().nullable().optional(),
  status: z.nativeEnum(TeacherStatus).optional(),
};

export const createTeacherSchema = z.object(teacherFields);
export const updateTeacherSchema = z.object(teacherFields).partial();

export const listTeachersQuerySchema = z.object({
  status: z.nativeEnum(TeacherStatus).optional(),
  q: z.string().trim().max(100).optional(),
});

const assignmentFields = {
  academicYearId: id,
  classId: id,
  sectionId: id,
  subjectId: id,
  isClassTeacher: z.boolean().optional(),
  status: z.nativeEnum(AssignmentStatus).optional(),
};

export const createAssignmentSchema = z.object(assignmentFields);
export const updateAssignmentSchema = z.object(assignmentFields).partial();

/** A teacher signs in with the address already on their profile unless one is supplied. */
export const teacherLoginSchema = z.object({
  email: nullableString(email),
  password: z.string().min(8).max(200).optional(),
});

export const idParamSchema = z.object({ id });
export const assignmentIdParamSchema = z.object({ assignmentId: id });
