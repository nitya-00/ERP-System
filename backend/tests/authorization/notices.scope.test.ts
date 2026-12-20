import { describe, expect, it } from "vitest";
import {
  canViewNotice,
  isAudienceValid,
  isNoticeVisible,
  matchesAudience,
  type NoticeAudienceValue,
  type NoticeViewer,
} from "../../src/modules/notices/notices.scope.js";

const admin: NoticeViewer = { roles: ["ADMIN"], teacherClassIds: [], teacherSectionIds: [], wardClassIds: [], wardSectionIds: [] };
const mathsTeacher: NoticeViewer = {
  roles: ["TEACHER"],
  teacherClassIds: ["cls-8"],
  teacherSectionIds: ["sec-a"],
  wardClassIds: [],
  wardSectionIds: [],
};
const parentOfClass8: NoticeViewer = {
  roles: ["PARENT"],
  teacherClassIds: [],
  teacherSectionIds: [],
  wardClassIds: ["cls-8"],
  wardSectionIds: ["sec-a"],
};
const parentElsewhere: NoticeViewer = {
  roles: ["PARENT"],
  teacherClassIds: [],
  teacherSectionIds: [],
  wardClassIds: ["cls-5"],
  wardSectionIds: ["sec-z"],
};

const all: NoticeAudienceValue = { type: "ALL" };
const teachers: NoticeAudienceValue = { type: "ROLE", role: "TEACHER" };
const class8: NoticeAudienceValue = { type: "CLASS", classId: "cls-8" };
const sectionA: NoticeAudienceValue = { type: "SECTION", sectionId: "sec-a" };

describe("notice audiences", () => {
  it("serves an ALL notice to every viewer", () => {
    for (const viewer of [admin, mathsTeacher, parentOfClass8, parentElsewhere]) {
      expect(matchesAudience(viewer, all)).toBe(true);
    }
  });

  it("serves a ROLE notice only to holders of that role", () => {
    expect(matchesAudience(mathsTeacher, teachers)).toBe(true);
    expect(matchesAudience(parentOfClass8, teachers)).toBe(false);
    expect(matchesAudience(admin, { type: "ROLE", role: "PARENT" })).toBe(true);
  });

  it("serves a CLASS notice to its teachers and to guardians of its students", () => {
    expect(matchesAudience(mathsTeacher, class8)).toBe(true);
    expect(matchesAudience(parentOfClass8, class8)).toBe(true);
    expect(matchesAudience(parentElsewhere, class8)).toBe(false);
  });

  it("serves a SECTION notice only to that section's teacher or guardians", () => {
    expect(matchesAudience(mathsTeacher, sectionA)).toBe(true);
    expect(matchesAudience(parentOfClass8, sectionA)).toBe(true);
    expect(matchesAudience(parentElsewhere, sectionA)).toBe(false);
  });

  it("lets an admin see every targeted notice", () => {
    expect(canViewNotice(admin, [{ type: "SECTION", sectionId: "sec-anything" }])).toBe(true);
  });

  it("shows a parent nothing when no audience names them", () => {
    expect(canViewNotice(parentElsewhere, [teachers, class8, sectionA])).toBe(false);
    expect(canViewNotice(parentElsewhere, [])).toBe(false);
  });

  it("rejects malformed audiences", () => {
    expect(isAudienceValid({ type: "ALL" })).toBe(true);
    expect(isAudienceValid({ type: "ROLE", role: "TEACHER" })).toBe(true);
    expect(isAudienceValid({ type: "ROLE", role: "" })).toBe(false);
    expect(isAudienceValid({ type: "CLASS", classId: "" })).toBe(false);
    expect(isAudienceValid({ type: "SECTION", sectionId: "" })).toBe(false);
  });
});

describe("notice visibility window", () => {
  const now = new Date("2026-12-20T10:00:00.000Z");

  it("hides drafts and archived notices from everyone", () => {
    expect(isNoticeVisible({ status: "DRAFT", publishAt: null, expiresAt: null }, now)).toBe(false);
    expect(isNoticeVisible({ status: "ARCHIVED", publishAt: null, expiresAt: null }, now)).toBe(false);
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: null, expiresAt: null }, now)).toBe(true);
  });

  it("honours scheduled publish and expiry", () => {
    const future = new Date("2026-12-21T00:00:00.000Z");
    const past = new Date("2026-12-19T00:00:00.000Z");
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: future, expiresAt: null }, now)).toBe(false);
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: past, expiresAt: null }, now)).toBe(true);
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: null, expiresAt: past }, now)).toBe(false);
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: null, expiresAt: future }, now)).toBe(true);
    // Expiry moment itself: the notice is over.
    expect(isNoticeVisible({ status: "PUBLISHED", publishAt: null, expiresAt: now }, now)).toBe(false);
  });
});
