import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("admissions routes authorization", () => {
  it("requires a session to list or read applications", async () => {
    const list = await request(app).get("/api/v1/admissions");
    const read = await request(app).get("/api/v1/admissions/app-1");

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to open, edit, decide, or enrol", async () => {
    const create = await request(app).post("/api/v1/admissions").send({});
    const update = await request(app).patch("/api/v1/admissions/app-1").send({});
    const transition = await request(app).post("/api/v1/admissions/app-1/transition").send({ status: "APPROVED" });
    const enrol = await request(app).post("/api/v1/admissions/app-1/enrol").send({});

    expect(create.status).toBe(401);
    expect(update.status).toBe(401);
    expect(transition.status).toBe(401);
    expect(enrol.status).toBe(401);
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/admissions")
      .set("Authorization", "Bearer placeholder-token")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
