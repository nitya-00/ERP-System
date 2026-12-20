import { describe, expect, it } from "vitest";
import { createNoticeSchema, listNoticesQuerySchema, updateNoticeSchema } from "../../src/modules/notices/notices.schema.js";

describe("notice validation", () => {
  it("accepts a notice with every audience kind", () => {
    const notice = createNoticeSchema.parse({
      title: " Sports Day ",
      body: "Sports Day is on 15 January.",
      priority: "HIGH",
      audiences: [
        { type: "ALL" },
        { type: "ROLE", role: "PARENT" },
        { type: "CLASS", classId: "cmh00000000000000000000aa" },
        { type: "SECTION", sectionId: "cmh00000000000000000000bb" },
      ],
    });
    expect(notice.title).toBe("Sports Day");
    expect(notice.audiences).toHaveLength(4);
  });

  it("requires a title, body, and at least one audience", () => {
    expect(() => createNoticeSchema.parse({ title: "", body: "x", audiences: [{ type: "ALL" }] })).toThrow();
    expect(() => createNoticeSchema.parse({ title: "T", body: "", audiences: [{ type: "ALL" }] })).toThrow();
    expect(() => createNoticeSchema.parse({ title: "T", body: "B", audiences: [] })).toThrow(
      "A notice needs at least one audience.",
    );
  });

  it("refuses an unknown audience type or role", () => {
    expect(() => createNoticeSchema.parse({ title: "T", body: "B", audiences: [{ type: "SCHOOL" }] })).toThrow();
    expect(() =>
      createNoticeSchema.parse({ title: "T", body: "B", audiences: [{ type: "ROLE", role: "STUDENT" }] }),
    ).toThrow();
  });

  it("refuses an expiry before the publish date", () => {
    expect(() =>
      updateNoticeSchema.parse({ publishAt: "2026-12-20", expiresAt: "2026-12-19" }),
    ).toThrow("Expiry must be after the publish date.");
    expect(updateNoticeSchema.parse({ publishAt: "2026-12-20", expiresAt: "2026-12-25" }).expiresAt).toBeInstanceOf(Date);
  });

  it("supports partial updates and paginates the list", () => {
    expect(updateNoticeSchema.parse({ priority: "URGENT" })).toEqual({ priority: "URGENT" });
    expect(listNoticesQuerySchema.parse({ page: "2", status: "PUBLISHED" })).toMatchObject({
      page: 2,
      status: "PUBLISHED",
      limit: 25,
    });
  });
});
