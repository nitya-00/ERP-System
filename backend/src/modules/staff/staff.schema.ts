import { StaffStatus } from "@prisma/client";
import { z } from "zod";

const id = z.string().cuid();
const shortText = (max: number) => z.string().trim().min(1).max(max);

/** Empty strings from forms become null so the database never stores blank contact data. */
const nullableString = (schema: z.ZodType<string>) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable().optional());

const optionalText = (max: number) => nullableString(z.string().trim().max(max));

const email = z.string().trim().toLowerCase().email().max(200);
const phone = z.string().trim().regex(/^\+?[0-9][0-9 -]{6,17}$/, "Enter a valid phone number.");

const staffFields = {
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
  status: z.nativeEnum(StaffStatus).optional(),
};

export const createStaffSchema = z.object(staffFields);
export const updateStaffSchema = z.object(staffFields).partial();

export const listStaffQuerySchema = z.object({
  status: z.nativeEnum(StaffStatus).optional(),
  q: z.string().trim().max(100).optional(),
});

export const idParamSchema = z.object({ id });
