/**
 * Notice targeting kept pure: which audiences a notice carries, whether its
 * publish window is open, and whether a given viewer falls inside it. The
 * service resolves audiences to concrete users only when publishing.
 */
export type NoticeAudienceValue =
  | { type: "ALL" }
  | { type: "ROLE"; role: string }
  | { type: "CLASS"; classId: string }
  | { type: "SECTION"; sectionId: string };

export type NoticeViewer = {
  roles: string[];
  /** Classes/sections where this user teaches. */
  teacherClassIds: string[];
  teacherSectionIds: string[];
  /** Classes/sections of the students this guardian is linked to. */
  wardClassIds: string[];
  wardSectionIds: string[];
};

export function isAudienceValid(audience: NoticeAudienceValue): boolean {
  switch (audience.type) {
    case "ALL":
      return true;
    case "ROLE":
      return audience.role.length > 0;
    case "CLASS":
      return audience.classId.length > 0;
    case "SECTION":
      return audience.sectionId.length > 0;
  }
}

/** A notice is readable only inside its own window and while published. */
export function isNoticeVisible(
  notice: { status: string; publishAt: Date | null; expiresAt: Date | null },
  now: Date,
): boolean {
  if (notice.status !== "PUBLISHED") return false;
  if (notice.publishAt && notice.publishAt.getTime() > now.getTime()) return false;
  if (notice.expiresAt && notice.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

/** Roles a class/section audience implicitly covers beyond guardians. */
function teaches(viewer: NoticeViewer, audience: NoticeAudienceValue): boolean {
  if (audience.type === "CLASS") return viewer.teacherClassIds.includes(audience.classId);
  if (audience.type === "SECTION") return viewer.teacherSectionIds.includes(audience.sectionId);
  return false;
}

function guardiansOrWards(viewer: NoticeViewer, audience: NoticeAudienceValue): boolean {
  if (audience.type === "CLASS") return viewer.wardClassIds.includes(audience.classId);
  if (audience.type === "SECTION") return viewer.wardSectionIds.includes(audience.sectionId);
  return false;
}

/**
 * One rule for every read path: an admin sees the school's notices, everyone
 * else only sees notices whose audience names their role, the class/section
 * they teach, or the class/section of their own children.
 */
export function matchesAudience(viewer: NoticeViewer, audience: NoticeAudienceValue): boolean {
  if (viewer.roles.includes("ADMIN")) return true;
  switch (audience.type) {
    case "ALL":
      return true;
    case "ROLE":
      return viewer.roles.includes(audience.role);
    case "CLASS":
    case "SECTION":
      return teaches(viewer, audience) || guardiansOrWards(viewer, audience);
  }
}

export function canViewNotice(viewer: NoticeViewer, audiences: NoticeAudienceValue[]): boolean {
  return audiences.some((audience) => matchesAudience(viewer, audience));
}
