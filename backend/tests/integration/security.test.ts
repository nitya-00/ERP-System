import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("security hardening", () => {
  it("rate-limits the credential surface far below the general API budget", async () => {
    // 20 sign-in attempts inside the window are answered by the handler
    // (404 when dev login is off in this environment, 401 with bad credentials).
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await request(app).post("/api/v1/auth/dev-login").send({});
      expect(response.status).not.toBe(429);
    }
    // The 21st is refused regardless of credentials.
    const limited = await request(app).post("/api/v1/auth/dev-login").send({});
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." },
    });
    // Standard draft-8 header so proxies can enforce it too.
    expect(limited.headers["ratelimit"]).toBeDefined();
  });

  it("keeps session reads (GET /auth/me) on the general API budget", async () => {
    // Restoring a session must survive page reloads — it is not a guessing
    // surface (it needs a valid bearer token), so it is not tightly limited.
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const response = await request(app).get("/api/v1/auth/me");
      expect(response.status).toBe(401);
      expect(response.status).not.toBe(429);
    }
  });

  it("answers malformed JSON with 400 instead of a 500, and never the parser detail", async () => {
    const response = await request(app)
      .post("/api/v1/students")
      .set("Content-Type", "application/json")
      .send('{"admissionNumber": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.message).toBe("Request validation failed.");
    // The raw parser message can echo request bytes — it must not be echoed.
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain("admissionNumber");
    expect(serialized).not.toMatch(/token|position|Unexpected/i);
    expect(serialized).not.toContain("stack");
  });

  it("never leaks a stack trace or internal detail on an unexpected failure", async () => {
    const notFound = await request(app).get("/api/v1/does-not-exist");
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe("NOT_FOUND");
    expect(JSON.stringify(notFound.body)).not.toContain("stack");

    const badToken = await request(app)
      .get("/api/v1/students")
      .set("Authorization", "Bearer not-a-real-token");
    expect(badToken.status).toBe(401);
    expect(JSON.stringify(badToken.body)).not.toContain("stack");
    expect(JSON.stringify(badToken.body)).not.toContain("jwt");
  });
});
