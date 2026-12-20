import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("fees routes authorization", () => {
  it("requires a session for fee structures and invoice generation", async () => {
    const list = await request(app).get("/api/v1/fees/structures");
    const create = await request(app).post("/api/v1/fees/structures").send({});
    const generate = await request(app).post("/api/v1/fees/structures/str-1/invoices").send({});

    expect(list.status).toBe(401);
    expect(create.status).toBe(401);
    expect(generate.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session for invoices and payments", async () => {
    const list = await request(app).get("/api/v1/fees/invoices");
    const read = await request(app).get("/api/v1/fees/invoices/inv-1");
    const payment = await request(app).post("/api/v1/fees/invoices/inv-1/payments").send({});

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(payment.status).toBe(401);
  });

  it("requires a session to read a child's fees", async () => {
    const response = await request(app).get("/api/v1/fees/children");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/fees/structures")
      .set("Authorization", "Bearer placeholder-token")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
