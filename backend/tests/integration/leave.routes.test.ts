import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("leave routes authorization", () => {
  it("requires a session to read leave lists", async () => {
    const all = await request(app).get("/api/v1/leave");
    const mine = await request(app).get("/api/v1/leave/mine");

    expect(all.status).toBe(401);
    expect(mine.status).toBe(401);
    expect(all.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to apply, record, decide or cancel", async () => {
    const apply = await request(app).post("/api/v1/leave/mine").send({ kind: "SICK", startDate: "2026-12-01", endDate: "2026-12-02" });
    const record = await request(app).post("/api/v1/leave").send({ kind: "SICK", startDate: "2026-12-01", endDate: "2026-12-02" });
    const decision = await request(app).post("/api/v1/leave/leave-1/decision").send({ status: "APPROVED" });
    const cancel = await request(app).post("/api/v1/leave/leave-1/cancel").send({});

    expect(apply.status).toBe(401);
    expect(record.status).toBe(401);
    expect(decision.status).toBe(401);
    expect(cancel.status).toBe(401);
    expect(apply.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/leave/mine")
      .set("Authorization", "Bearer placeholder-token")
      .send({ kind: "SICK", startDate: "2026-12-01", endDate: "2026-12-02" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
