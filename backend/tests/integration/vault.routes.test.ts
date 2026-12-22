import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../src/app.js";

const PASSWORD = "integration-vault-password";
let original: string | undefined;

beforeEach(() => {
  original = process.env.VAULT_PASSWORD;
  process.env.VAULT_PASSWORD = PASSWORD;
});

afterEach(() => {
  if (original === undefined) delete process.env.VAULT_PASSWORD;
  else process.env.VAULT_PASSWORD = original;
});

describe("finance vault unlock", () => {
  it("exchanges the vault password for a vault token", async () => {
    const response = await request(app)
      .post("/api/v1/auth/vault")
      .send({ password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.vaultToken).toEqual(expect.any(String));
    expect(response.body.data.expiresAt).toEqual(expect.any(String));
  });

  it("refuses a wrong vault password", async () => {
    const response = await request(app)
      .post("/api/v1/auth/vault")
      .send({ password: "guess-wrong" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_VAULT_PASSWORD");
  });

  it("rejects an empty body before any comparison runs", async () => {
    const response = await request(app).post("/api/v1/auth/vault").send({});

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("answers 404 when VAULT_PASSWORD is not configured", async () => {
    delete process.env.VAULT_PASSWORD;

    const response = await request(app)
      .post("/api/v1/auth/vault")
      .send({ password: PASSWORD });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("VAULT_NOT_CONFIGURED");
  });

  it("checks the session before the vault on fee reads", async () => {
    // No session → 401 regardless of any vault token: authenticate runs first.
    const response = await request(app).get("/api/v1/fees/invoices");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");

    const badToken = await request(app)
      .get("/api/v1/fees/invoices")
      .set("Authorization", "Bearer placeholder-token");

    expect(badToken.status).toBe(401);
    expect(badToken.body.error.code).toBe("INVALID_TOKEN");
  });
});

describe("profile maintenance", () => {
  it("requires a session to update the profile", async () => {
    const response = await request(app)
      .patch("/api/v1/auth/me")
      .send({ displayName: "Anyone" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before validation runs", async () => {
    const response = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", "Bearer placeholder-token")
      .send({ displayName: "Anyone" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
