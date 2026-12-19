import { Gender, RecordStatus } from "@prisma/client";
import { z } from "zod";
import {
  birthDate,
  email,
  emptyToNull,
  id,
  named,
  optionalText,
  phone,
  rollNumber,
} from "../../common/validators/primitives.js";
import { guardianInputSchema } from "../guardians/guardians.schema.js";

export const enrollmentInputSchema = z.object({
  academicYearId: id,
  classId: id,
  sectionId: id,
  rollNumber: rollNumber.optional(),
});

const studentFields = {
  admissionNumber: named(30),
  firstName: named(60),
  middleName: optionalText(60),
  lastName: named(60),
  gender: z.nativeEnum(Gender).nullable().optional(),
  dateOfBirth: emptyToNull(birthDate),
  bloodGroup: optionalText(10),
  phone: emptyToNull(phone),
  address: optionalText(300),
  email: emptyToNull(email),
  admissionDate: emptyToNull(z.coerce.date()),
  status: z.nativeEnum(RecordStatus).optional(),
};

export const createStudentSchema = z.object(studentFields).extend({
  enrollment: enrollmentInputSchema.optional(),
  guardians: z.array(guardianInputSchema).max(6).optional(),
});

export const updateStudentSchema = z.object(studentFields).partial();

export const createEnrollmentSchema = enrollmentInputSchema;

export const listStudentsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  classId: id.optional(),
  sectionId: id.optional(),
  academicYearId: id.optional(),
  status: z.nativeEnum(RecordStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const idParamSchema = z.object({ id });
export const guardianIdParamSchema = z.object({ guardianId: id });
