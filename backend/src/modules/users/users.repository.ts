import { getPrisma } from "../../config/database.js";

export function findUserByAuthUserId(authUserId: string) {
  return getPrisma().user.findFirst({
    where: { authUserId },
    include: {
      roles: {
        include: {
          role: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });
}

/** Minimal lookup for dev sign-in: identity fields only, no role graph. */
export function findUserByEmail(email: string) {
  return getPrisma().user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, schoolId: true, authUserId: true, email: true, status: true },
  });
}

export function recordSuccessfulLogin(userId: string) {
  return getPrisma().user.update({
    where: { id: userId },
    data: { lastLoginAt: new Date() },
  });
}

/** Profile fields a user may maintain about themselves. */
export function updateUserProfile(
  userId: string,
  data: { displayName?: string; phone?: string | null },
) {
  return getPrisma().user.update({
    where: { id: userId },
    data,
    select: { displayName: true, phone: true },
  });
}
