import type { Request } from "express";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "../../src/common/errors/app-error.js";
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "../../src/common/constants/roles.js";
import { authorizePermissions, authorizeRoles } from "../../src/middleware/authorization.middleware.js";

const user = {
  id: "user-1",
  schoolId: "school-1",
  authUserId: "auth-1",
  email: "teacher@example.com",
  displayName: "Teacher",
  roles: ["TEACHER" as const],
  permissions: ["ATTENDANCE_CREATE"],
};

describe("authorization middleware", () => {
  it("allows a user with the required role and permission", () => {
    const next = vi.fn();
    authorizeRoles("TEACHER")({ user } as Request, {} as never, next);
    authorizePermissions("ATTENDANCE_CREATE")({ user } as Request, {} as never, next);

    expect(next).toHaveBeenCalledWith();
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("denies a teacher an admin-only role", () => {
    const next = vi.fn();
    authorizeRoles("ADMIN")({ user } as Request, {} as never, next);

    const error = next.mock.calls[0][0];
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe("FORBIDDEN");
  });
});

describe("role permission matrix", () => {
  it("gives the admin every permission", () => {
    expect(ROLE_PERMISSIONS.ADMIN).toEqual(Object.values(PERMISSIONS));
  });

  it("keeps teacher and assignment management admin-only", () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain(PERMISSIONS.TEACHERS_MANAGE);
    expect(ROLE_PERMISSIONS.ADMIN).toContain(PERMISSIONS.TEACHER_ASSIGNMENTS_MANAGE);
    expect(ROLE_PERMISSIONS.TEACHER).not.toContain(PERMISSIONS.TEACHERS_MANAGE);
    expect(ROLE_PERMISSIONS.TEACHER).not.toContain(PERMISSIONS.TEACHER_ASSIGNMENTS_MANAGE);
    expect(ROLE_PERMISSIONS.PARENT).not.toContain(PERMISSIONS.TEACHERS_MANAGE);
    expect(ROLE_PERMISSIONS.PARENT).not.toContain(PERMISSIONS.TEACHER_ASSIGNMENTS_MANAGE);
  });

  it("keeps admission decisions admin-only", () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain(PERMISSIONS.ADMIN_ADMISSIONS_MANAGE);
    expect(ROLE_PERMISSIONS.TEACHER).not.toContain(PERMISSIONS.ADMIN_ADMISSIONS_MANAGE);
    expect(ROLE_PERMISSIONS.PARENT).not.toContain(PERMISSIONS.ADMIN_ADMISSIONS_MANAGE);
  });

  it("only grants self-scoped reads to parents", () => {
    expect(ROLE_PERMISSIONS.PARENT).toEqual([
      PERMISSIONS.CHILDREN_VIEW_SELF,
      PERMISSIONS.ATTENDANCE_VIEW_SELF,
      PERMISSIONS.RESULT_VIEW_SELF,
      PERMISSIONS.FEE_VIEW_SELF,
    ]);
    expect(ROLE_PERMISSIONS.PARENT).not.toContain(PERMISSIONS.ADMIN_STUDENT_CREATE);
    expect(ROLE_PERMISSIONS.PARENT).not.toContain(PERMISSIONS.ADMIN_STUDENT_VIEW);
    expect(ROLE_PERMISSIONS.TEACHER).not.toContain(PERMISSIONS.ADMIN_FEES_MANAGE);
    expect(ROLE_PERMISSIONS.TEACHER).not.toContain(PERMISSIONS.CHILDREN_VIEW_SELF);
  });

  it("covers every declared role", () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([...ROLES].sort());
  });
});
