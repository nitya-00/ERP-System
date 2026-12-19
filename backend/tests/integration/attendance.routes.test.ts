import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("attendance routes authorization", () => {
  it("requires a session to read registers and rosters", async () => {
    const sessions = await request(app).get("/api/v1/attendance/sessions");
    const session = await request(app).get("/api/v1/attendance/sessions/att-1");
    const roster = await request(app).get("/api/v1/attendance/roster?sectionId=s1&academicYearId=y1");

    expect(sessions.status).toBe(401);
    expect(session.status).toBe(401);
    expect(roster.status).toBe(401);
    expect(sessions.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to take or change a register", async () => {
    const create = await request(app).post("/api/v1/attendance/sessions").send({});
    const update = await request(app).patch("/api/v1/attendance/sessions/att-1").send({});

    expect(create.status).toBe(401);
    expect(update.status).toBe(401);
  });

  it("requires a session to read a child's attendance", async () => {
    const response = await request(app).get("/api/v1/attendance/children");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/attendance/sessions")
      .set("Authorization", "Bearer placeholder-token")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
