import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("teachers routes authorization", () => {
  it("requires a session before any teacher record is read", async () => {
    const response = await request(app).get("/api/v1/teachers");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/teachers")
      .set("Authorization", "Bearer placeholder-token")
      .send({ employeeNumber: "T-1", firstName: "Anjali", lastName: "Deshpande" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });

  it("registers GET /teachers/me (authenticate only, no TEACHERS_MANAGE gate)", async () => {
    // Without a session the endpoint answers the standard auth challenge;
    // the live behaviour (own record for teachers, 404 for admins) is
    // covered by the service lookup against `teacher.userId`.
    const response = await request(app).get("/api/v1/teachers/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("protects assignment and login endpoints too", async () => {
    const assignment = await request(app).post("/api/v1/teachers/any-id/assignments").send({});
    const login = await request(app).post("/api/v1/teachers/any-id/login").send({});
    const patch = await request(app).patch("/api/v1/teachers/assignments/any-id").send({});

    expect(assignment.status).toBe(401);
    expect(login.status).toBe(401);
    expect(patch.status).toBe(401);
  });
});
