import { describe, expect, it } from "vitest";
import { updateProfileSchema } from "../../src/modules/auth/auth.schema.js";

describe("updateProfileSchema", () => {
  it("accepts a display name and phone together", () => {
    const parsed = updateProfileSchema.parse({
      displayName: "  Priya Nair  ",
      phone: "+91 98765 43210",
    });

    expect(parsed.displayName).toBe("Priya Nair");
    expect(parsed.phone).toBe("+91 98765 43210");
  });

  it("accepts updating only one field", () => {
    expect(updateProfileSchema.parse({ displayName: "Sunil K." }).phone).toBeUndefined();
    expect(updateProfileSchema.parse({ phone: "" }).phone).toBeNull();
  });

  it("rejects an empty update", () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: " " }).success).toBe(false);
  });

  it("rejects names that are too short or absurdly long", () => {
    expect(updateProfileSchema.safeParse({ displayName: "A" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "x".repeat(121) }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: "9".repeat(31) }).success).toBe(false);
  });
});
