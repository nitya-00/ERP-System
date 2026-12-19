import { GuardianRelationship } from "@prisma/client";
import { z } from "zod";
import { email, emptyToNull, id, named, optionalText, password, phone } from "../../common/validators/primitives.js";

/** Guardian fields when creating or editing a person record. */
export const guardianPersonSchema = z.object({
  firstName: named(60),
  lastName: named(60),
  phone: phone,
  email: emptyToNull(email),
  occupation: optionalText(80),
});

export const createGuardianSchema = guardianPersonSchema;
export const updateGuardianSchema = guardianPersonSchema.partial();

/** Guardian fields plus the relationship, used when a student is created with guardians. */
export const guardianInputSchema = guardianPersonSchema.extend({
  relationship: z.nativeEnum(GuardianRelationship),
  isPrimary: z.boolean().optional(),
  canReceiveNotifications: z.boolean().optional(),
});

/** Either link a guardian that already exists, or supply the details to create one. */
export const linkGuardianSchema = guardianPersonSchema
  .partial({ phone: true, firstName: true, lastName: true })
  .extend({
    guardianId: id.optional(),
    relationship: z.nativeEnum(GuardianRelationship),
    isPrimary: z.boolean().optional(),
    canReceiveNotifications: z.boolean().optional(),
  })
  .refine((value) => value.guardianId || (value.firstName && value.lastName && value.phone), {
    message: "Provide an existing guardianId, or the guardian's first name, last name and phone.",
    path: ["guardianId"],
  });

export const guardianQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const guardianLoginSchema = z.object({
  email: emptyToNull(email),
  password: password.optional(),
});

export const idParamSchema = z.object({ id });
export const guardianIdParamSchema = z.object({ guardianId: id });
