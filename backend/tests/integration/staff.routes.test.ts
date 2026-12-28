import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("staff routes authorization", () => {
  it("requires a session before any staff record is read", async () => {
    const list = await request(app).get("/api/v1/staff");
    const read = await request(app).get("/api/v1/staff/staff-1");

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to create or update staff records", async () => {
    const create = await request(app)
      .post("/api/v1/staff")
      .send({ employeeNumber: "STF-1", firstName: "Meera", lastName: "Iyer" });
    const patch = await request(app).patch("/api/v1/staff/staff-1").send({ designation: "Supervisor" });

    expect(create.status).toBe(401);
    expect(patch.status).toBe(401);
    expect(create.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/staff")
      .set("Authorization", "Bearer placeholder-token")
      .send({ employeeNumber: "STF-1", firstName: "Meera", lastName: "Iyer" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
