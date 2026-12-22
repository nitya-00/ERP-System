import { z } from "zod";

/** Signed-in users maintain their own profile: display name + contact phone. */
export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Keep the display name under 120 characters.")
      .optional(),
    phone: z
      .string()
      .trim()
      .max(30, "Keep the phone number under 30 characters.")
      .optional()
      .transform((value) => (value === undefined ? undefined : value === "" ? null : value)),
  })
  .refine((value) => value.displayName !== undefined || value.phone !== undefined, {
    message: "Nothing to update.",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
