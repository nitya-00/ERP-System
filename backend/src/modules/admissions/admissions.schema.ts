import { AdmissionStatus, Gender, GuardianRelationship } from "@prisma/client";
import { z } from "zod";
import { birthDate, email, emptyToNull, id, named, optionalText, phone, rollNumber } from "../../common/validators/primitives.js";
import { guardianInputSchema } from "../guardians/guardians.schema.js";

const guardianContactSchema = z.object({
  firstName: named(60),
  lastName: named(60),
  phone: phone,
  email: emptyToNull(email),
  relationship: z.nativeEnum(GuardianRelationship),
});

const applicationFields = {
  academicYearId: id,
  appliedClassId: id,
  firstName: named(60),
  middleName: optionalText(60),
  lastName: named(60),
  dateOfBirth: emptyToNull(birthDate),
  gender: z.nativeEnum(Gender).nullable().optional(),
  guardian: guardianContactSchema,
  notes: optionalText(1000),
};

/** Only an enquiry or a full application can be opened; decisions come later. */
export const createApplicationSchema = z.object(applicationFields).extend({
  status: z.enum([AdmissionStatus.ENQUIRY, AdmissionStatus.APPLICATION]).optional(),
});

export const updateApplicationSchema = z.object(applicationFields).partial();

export const transitionSchema = z.object({
  status: z.nativeEnum(AdmissionStatus),
  note: optionalText(1000),
});

/** Enrolment needs the placement; the guardian details come from the application. */
export const enrolSchema = z.object({
  sectionId: id,
  rollNumber: rollNumber.optional(),
  /** Extra guardians beyond the applicant's own contact, for example a second parent. */
  guardians: z.array(guardianInputSchema).max(5).optional(),
});

export const listApplicationsQuerySchema = z.object({
  status: z.nativeEnum(AdmissionStatus).optional(),
  academicYearId: id.optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const idParamSchema = z.object({ id });
