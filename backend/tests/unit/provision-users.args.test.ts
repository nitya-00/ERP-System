import { describe, expect, it } from "vitest";
import { parseProvisionArgs } from "../../src/database/provision-users.args.js";

describe("parseProvisionArgs", () => {
  it("parses a complete create command", () => {
    const command = parseProvisionArgs([
      "create",
      "--email", "Principal@School.Edu",
      "--role", "admin",
      "--name", "Vandana Rao",
      "--password", "supersecret1",
      "--school", "NHATC",
    ]);

    expect(command).toEqual({
      kind: "create",
      email: "principal@school.edu",
      role: "ADMIN",
      name: "Vandana Rao",
      password: "supersecret1",
      schoolCode: "NHATC",
    });
  });

  it("defaults the school code and leaves optional values undefined", () => {
    const command = parseProvisionArgs(["create", "--email", "a@b.com", "--role", "PARENT"]);
    expect(command).toEqual({
      kind: "create",
      email: "a@b.com",
      role: "PARENT",
      name: undefined,
      password: undefined,
      schoolCode: "NHATC",
    });
  });

  it("rejects an unknown role", () => {
    expect(() => parseProvisionArgs(["create", "--email", "a@b.com", "--role", "STUDENT"])).toThrow(
      "--role must be one of ADMIN, TEACHER, PARENT.",
    );
  });

  it("rejects a missing or malformed email", () => {
    expect(() => parseProvisionArgs(["create"])).toThrow("A valid --email is required.");
    expect(() => parseProvisionArgs(["create", "--email", "not-an-email", "--role", "ADMIN"])).toThrow(
      "A valid --email is required.",
    );
  });

  it("rejects a short password and dangling options", () => {
    expect(() =>
      parseProvisionArgs(["create", "--email", "a@b.com", "--role", "ADMIN", "--password", "short"]),
    ).toThrow("--password must be at least 8 characters.");
    expect(() => parseProvisionArgs(["create", "--email", "a@b.com", "--role"])).toThrow("Missing value for --role.");
    expect(() => parseProvisionArgs(["create", "--email", "a@b.com", "--role", "ADMIN", "extra"])).toThrow(
      'Unexpected argument "extra".',
    );
  });

  it("supports list and help commands", () => {
    expect(parseProvisionArgs(["list"])).toEqual({ kind: "list" });
    expect(parseProvisionArgs([])).toEqual({ kind: "help" });
    expect(parseProvisionArgs(["help"])).toEqual({ kind: "help" });
    expect(() => parseProvisionArgs(["delete"])).toThrow('Unknown command "delete".');
  });
});
