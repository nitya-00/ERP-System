import type { Prisma } from "@prisma/client";
import { getPrisma } from "../../config/database.js";
import type { NoticeViewer } from "./notices.scope.js";

const noticeInclude = {
  audiences: true,
} satisfies Prisma.NoticeInclude;

export type NoticeFilter = {
  status?: string;
  priority?: string;
  q?: string;
  page: number;
  limit: number;
};

/**
 * The Prisma-side twin of `matchesAudience`: same rule, expressed as SQL, so
 * pagination counts stay correct for non-admin viewers.
 */
function audienceWhere(schoolId: string, viewer: NoticeViewer): Prisma.NoticeAudienceWhereInput {
  const teachableClasses = viewer.teacherClassIds;
  const teachableSections = viewer.teacherSectionIds;
  const wardClasses = viewer.wardClassIds;
  const wardSections = viewer.wardSectionIds;
  const classIds = [...new Set([...teachableClasses, ...wardClasses])];
  const sectionIds = [...new Set([...teachableSections, ...wardSections])];

  return {
    schoolId,
    OR: [
      { type: "ALL" as const },
      { type: "ROLE" as const, role: { in: viewer.roles } },
      ...(classIds.length ? [{ type: "CLASS" as const, classId: { in: classIds } }] : []),
      ...(sectionIds.length ? [{ type: "SECTION" as const, sectionId: { in: sectionIds } }] : []),
    ],
  };
}

export async function listNotices(schoolId: string, filter: NoticeFilter, viewer: NoticeViewer, now: Date) {
  const isAdmin = viewer.roles.includes("ADMIN");
  const where: Prisma.NoticeWhereInput = {
    schoolId,
    ...(filter.status ? { status: filter.status as never } : {}),
    ...(filter.priority ? { priority: filter.priority as never } : {}),
    ...(filter.q ? { title: { contains: filter.q, mode: "insensitive" as const } } : {}),
    ...(isAdmin
      ? {}
      : {
          status: "PUBLISHED" as const,
          AND: [
            { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ],
          audiences: { some: audienceWhere(schoolId, viewer) },
        }),
  };

  const [rows, total] = await Promise.all([
    getPrisma().notice.findMany({
      where,
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: noticeInclude,
    }),
    getPrisma().notice.count({ where }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit };
}

export async function getNotice(schoolId: string, id: string) {
  return getPrisma().notice.findFirst({ where: { id, schoolId }, include: noticeInclude });
}

/** The viewer's world: where they teach, and where their children are placed. */
export async function findViewerContext(
  schoolId: string,
  actor: { id: string; email: string; roles: string[] },
): Promise<NoticeViewer> {
  const base: NoticeViewer = {
    roles: actor.roles,
    teacherClassIds: [],
    teacherSectionIds: [],
    wardClassIds: [],
    wardSectionIds: [],
  };

  const [teacher, guardians] = await Promise.all([
    actor.roles.includes("TEACHER")
      ? getPrisma().teacher.findFirst({ where: { schoolId, userId: actor.id }, select: { id: true } })
      : Promise.resolve(null),
    actor.roles.includes("PARENT")
      ? getPrisma().guardian.findMany({
          where: { schoolId, OR: [{ userId: actor.id }, { email: actor.email }] },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  if (teacher) {
    const assignments = await getPrisma().teacherAssignment.findMany({
      where: { schoolId, teacherId: teacher.id, status: "ACTIVE" },
      select: { classId: true, sectionId: true },
    });
    base.teacherClassIds = [...new Set(assignments.map(({ classId }) => classId))];
    base.teacherSectionIds = [...new Set(assignments.map(({ sectionId }) => sectionId))];
  }

  if (guardians.length > 0) {
    const links = await getPrisma().guardianStudent.findMany({
      where: { schoolId, guardianId: { in: guardians.map(({ id }) => id) } },
      select: { studentId: true },
    });
    const studentIds = [...new Set(links.map(({ studentId }) => studentId))];
    if (studentIds.length > 0) {
      const enrollments = await getPrisma().enrollment.findMany({
        where: { schoolId, studentId: { in: studentIds }, status: "ACTIVE" },
        select: { classId: true, sectionId: true },
      });
      base.wardClassIds = [...new Set(enrollments.map(({ classId }) => classId))];
      base.wardSectionIds = [...new Set(enrollments.map(({ sectionId }) => sectionId))];
    }
  }

  return base;
}

/* ------------------------------- fan-out ---------------------------------- */

/** Every active user of the school (ALL audience). */
export function findAllUserIds(schoolId: string) {
  return getPrisma()
    .user.findMany({ where: { schoolId, status: { not: "SUSPENDED" } }, select: { id: true } })
    .then((rows) => rows.map(({ id }) => id));
}

/** Users holding a specific role key (ROLE audience). */
export function findUserIdsByRole(schoolId: string, roleKey: string) {
  return getPrisma()
    .user.findMany({
      where: { schoolId, status: { not: "SUSPENDED" }, roles: { some: { role: { key: roleKey } } } },
      select: { id: true },
    })
    .then((rows) => rows.map(({ id }) => id));
}

/**
 * Guardians of students placed in a class/section, plus the teachers
 * assigned to it — the people a class or section notice is actually for.
 */
export async function findAudienceUserIds(
  schoolId: string,
  audience: { type: string; classId?: string | null; sectionId?: string | null },
): Promise<string[]> {
  if (audience.type === "ALL") return findAllUserIds(schoolId);
  if (audience.type === "ROLE") return [];

  const placement = audience.classId
    ? { classId: audience.classId }
    : { sectionId: audience.sectionId ?? "" };

  const [guardians, teachers] = await Promise.all([
    getPrisma()
      .guardian.findMany({
        where: {
          schoolId,
          students: {
            some: {
              student: { status: "ACTIVE", enrollments: { some: { status: "ACTIVE", ...placement } } },
            },
          },
        },
        select: { userId: true },
      })
      .then((rows) => rows.map(({ userId }) => userId).filter((id): id is string => Boolean(id))),
    getPrisma()
      .teacherAssignment.findMany({
        where: { schoolId, status: "ACTIVE", ...placement },
        select: { teacher: { select: { userId: true } } },
      })
      .then((rows) => rows.map(({ teacher }) => teacher.userId).filter((id): id is string => Boolean(id))),
  ]);

  return [...new Set([...guardians, ...teachers])];
}

/** Idempotent: publishing twice must not double anyone's inbox. */
export async function createNotifications(
  schoolId: string,
  noticeId: string,
  userIds: string[],
): Promise<number> {
  if (userIds.length === 0) return 0;
  const result = await getPrisma().notification.createMany({
    data: userIds.map((userId) => ({ schoolId, noticeId, userId })),
    skipDuplicates: true,
  });
  return result.count;
}

/* ----------------------------- own inbox ---------------------------------- */

export async function listNotifications(
  schoolId: string,
  userId: string,
  filter: { unread?: boolean; page: number; limit: number },
) {
  const where: Prisma.NotificationWhereInput = {
    schoolId,
    userId,
    ...(filter.unread === undefined ? {} : filter.unread ? { readAt: null } : { readAt: { not: null } }),
  };
  const [rows, total, unreadCount] = await Promise.all([
    getPrisma().notification.findMany({
      where,
      orderBy: [{ readAt: "asc" }, { createdAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
      include: {
        notice: { select: { id: true, title: true, body: true, priority: true, publishAt: true, expiresAt: true } },
      },
    }),
    getPrisma().notification.count({ where }),
    getPrisma().notification.count({ where: { schoolId, userId, readAt: null } }),
  ]);
  return { rows, total, page: filter.page, limit: filter.limit, unreadCount };
}

export function getNotification(schoolId: string, id: string, userId: string) {
  return getPrisma().notification.findFirst({ where: { id, schoolId, userId } });
}

export function markRead(schoolId: string, id: string, userId: string) {
  return getPrisma().notification.updateMany({
    where: { id, schoolId, userId, readAt: null },
    data: { readAt: new Date() },
  });
}

export function markAllRead(schoolId: string, userId: string) {
  return getPrisma().notification.updateMany({
    where: { schoolId, userId, readAt: null },
    data: { readAt: new Date() },
  });
}
