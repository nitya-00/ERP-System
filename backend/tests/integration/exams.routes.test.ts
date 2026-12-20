import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("exams and results routes authorization", () => {
  it("requires a session to list or read exams", async () => {
    const list = await request(app).get("/api/v1/exams");
    const read = await request(app).get("/api/v1/exams/exam-1");
    const sheets = await request(app).get("/api/v1/exams/exam-1/sheets");

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(sheets.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to create exams and sheets", async () => {
    const create = await request(app).post("/api/v1/exams").send({});
    const patch = await request(app).patch("/api/v1/exams/exam-1").send({});
    const sheet = await request(app).post("/api/v1/exams/exam-1/sheets").send({});

    expect(create.status).toBe(401);
    expect(patch.status).toBe(401);
    expect(sheet.status).toBe(401);
  });

  it("requires a session to enter marks or move the workflow", async () => {
    const marks = await request(app).put("/api/v1/exams/sheets/sheet-1/marks").send({ marks: [] });
    const read = await request(app).get("/api/v1/exams/sheets/sheet-1");
    const transition = await request(app).post("/api/v1/exams/sheets/sheet-1/transition").send({ status: "SUBMITTED" });

    expect(marks.status).toBe(401);
    expect(read.status).toBe(401);
    expect(transition.status).toBe(401);
  });

  it("requires a session to read a child's results", async () => {
    const response = await request(app).get("/api/v1/results/children");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .put("/api/v1/exams/sheets/sheet-1/marks")
      .set("Authorization", "Bearer placeholder-token")
      .send({ marks: [] });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
