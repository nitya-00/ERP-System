import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("payroll routes authorization", () => {
  it("requires a session for structures and runs", async () => {
    const structures = await request(app).get("/api/v1/payroll/structures");
    const runs = await request(app).get("/api/v1/payroll/runs");

    expect(structures.status).toBe(401);
    expect(runs.status).toBe(401);
    expect(structures.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to create, transition or adjust", async () => {
    const structure = await request(app).post("/api/v1/payroll/structures").send({ base: 45000 });
    const run = await request(app).post("/api/v1/payroll/runs").send({ year: 2026, month: 12 });
    const transition = await request(app).patch("/api/v1/payroll/runs/run-1").send({ status: "POSTED" });
    const regenerate = await request(app).post("/api/v1/payroll/runs/run-1/regenerate").send({});
    const payslip = await request(app).patch("/api/v1/payroll/payslips/slip-1").send({ otherDeduction: 100 });

    expect(structure.status).toBe(401);
    expect(run.status).toBe(401);
    expect(transition.status).toBe(401);
    expect(regenerate.status).toBe(401);
    expect(payslip.status).toBe(401);
    expect(run.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission or vault checks run", async () => {
    const response = await request(app)
      .get("/api/v1/payroll/runs")
      .set("Authorization", "Bearer placeholder-token");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
