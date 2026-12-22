import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../src/common/errors/app-error.js";
import {
  requireFinanceVault,
  unlockFinanceVault,
  verifyFinanceVault,
} from "../../src/middleware/finance-vault.middleware.js";

const PASSWORD = "vault-test-password";
let original: string | undefined;

beforeEach(() => {
  original = process.env.VAULT_PASSWORD;
  process.env.VAULT_PASSWORD = PASSWORD;
});

afterEach(() => {
  if (original === undefined) delete process.env.VAULT_PASSWORD;
  else process.env.VAULT_PASSWORD = original;
});

async function expectAppError(promise: Promise<unknown>, code: string, statusCode: number) {
  await expect(promise).rejects.toMatchObject({ name: "AppError", code, statusCode });
}

describe("finance vault tokens", () => {
  it("mints a token for the right password and verifies it", async () => {
    const session = await unlockFinanceVault(PASSWORD);

    expect(session.vaultToken).toBeTruthy();
    expect(new Date(session.expiresAt).getTime()).toBeGreaterThan(Date.now());
    await expect(verifyFinanceVault(session.vaultToken)).resolves.toBeUndefined();
  });

  it("refuses a wrong password without leaking whether it is close", async () => {
    await expectAppError(
      unlockFinanceVault("not-the-vault-password"),
      "INVALID_VAULT_PASSWORD",
      401,
    );
  });

  it("answers 404 when the vault is not configured, as if unimplemented", async () => {
    delete process.env.VAULT_PASSWORD;

    await expectAppError(unlockFinanceVault(PASSWORD), "VAULT_NOT_CONFIGURED", 404);
  });

  it("rejects garbage, foreign and expired tokens with VAULT_REQUIRED", async () => {
    await expectAppError(verifyFinanceVault("not-a-token"), "VAULT_REQUIRED", 403);

    const expired = await unlockFinanceVault(PASSWORD, -10);
    await expectAppError(verifyFinanceVault(expired.vaultToken), "VAULT_REQUIRED", 403);
  });

  it("fails closed when the password is removed after minting", async () => {
    const session = await unlockFinanceVault(PASSWORD);
    delete process.env.VAULT_PASSWORD;

    await expectAppError(verifyFinanceVault(session.vaultToken), "VAULT_REQUIRED", 403);
  });
});

describe("requireFinanceVault middleware", () => {
  function run(header: string | undefined) {
    const req = {
      header: (name: string) => (name === "x-vault-token" ? header : undefined),
    } as unknown as Request;
    const next = vi.fn<NextFunction>();
    return { next, done: requireFinanceVault(req, {} as Response, next) };
  }

  it("locks the route when no vault token is presented", async () => {
    const { next, done } = run(undefined);
    await done;

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({
      name: "AppError",
      code: "VAULT_REQUIRED",
      statusCode: 403,
    });
  });

  it("locks the route for an invalid vault token", async () => {
    const { next, done } = run("forged-token");
    await done;

    expect(next.mock.calls[0][0]).toMatchObject({ code: "VAULT_REQUIRED", statusCode: 403 });
  });

  it("opens the route for a freshly minted vault token", async () => {
    const session = await unlockFinanceVault(PASSWORD);
    const { next, done } = run(session.vaultToken);
    await done;

    expect(next).toHaveBeenCalledWith();
  });
});
