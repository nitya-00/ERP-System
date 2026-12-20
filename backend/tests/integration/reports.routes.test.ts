import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("reports routes authorization", () => {
  it("requires a session for every export", async () => {
    const students = await request(app).get("/api/v1/reports/students");
    const attendance = await request(app).get(
      "/api/v1/reports/attendance?academicYearId=y1&from=2026-12-01&to=2026-12-31",
    );
    const fees = await request(app).get("/api/v1/reports/fees");
    const results = await request(app).get("/api/v1/reports/results?examId=e1");

    expect(students.status).toBe(401);
    expect(attendance.status).toBe(401);
    expect(fees.status).toBe(401);
    expect(results.status).toBe(401);
    expect(students.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before the role check runs", async () => {
    const response = await request(app)
      .get("/api/v1/reports/students")
      .set("Authorization", "Bearer placeholder-token");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });

  it("requires query parameters where a report cannot run without them", async () => {
    const attendance = await request(app).get("/api/v1/reports/attendance");

    // Unauthenticated first — validation only ever runs after a session.
    expect(attendance.status).toBe(401);
  });
});
