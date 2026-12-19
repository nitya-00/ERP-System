import { z } from "zod";

/** Shared validation primitives so every module accepts contact data the same way. */

export const id = z.string().cuid();

export const named = (max: number) => z.string().trim().min(1).max(max);

/** Empty strings from forms become null so the database never stores blanks. */
export const emptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable().optional());

export const optionalText = (max: number) => emptyToNull(z.string().trim().max(max));

export const email = z.string().trim().toLowerCase().email().max(200);

export const phone = z.string().trim().regex(/^\+?[0-9][0-9 -]{6,17}$/, "Enter a valid phone number.");

export const birthDate = z.coerce.date().max(new Date(), "Date of birth cannot be in the future.");

/** Roll numbers arrive as "3", 3, or blank from different screens. */
export const rollNumber = z.preprocess(
  (value) => (value === undefined || value === null || value === "" ? undefined : String(value)),
  z.string().trim().min(1).max(10),
);

export const password = z.string().min(8).max(200);
