import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("students, children and guardians routes authorization", () => {
  it("requires a session for student records", async () => {
    const list = await request(app).get("/api/v1/students");
    const read = await request(app).get("/api/v1/students/stu-1");
    const create = await request(app).post("/api/v1/students").send({});

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(create.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session for placement, guardian links and children", async () => {
    const enrollment = await request(app).post("/api/v1/students/stu-1/enrollments").send({});
    const link = await request(app).post("/api/v1/students/stu-1/guardians").send({});
    const unlink = await request(app).delete("/api/v1/students/stu-1/guardians/gua-1");
    const children = await request(app).get("/api/v1/children");

    expect(enrollment.status).toBe(401);
    expect(link.status).toBe(401);
    expect(unlink.status).toBe(401);
    expect(children.status).toBe(401);
    expect(children.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session for bulk promotion", async () => {
    const response = await request(app).post("/api/v1/students/promotions").send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session for guardian records and parent logins", async () => {
    const list = await request(app).get("/api/v1/guardians");
    const create = await request(app).post("/api/v1/guardians").send({});
    const login = await request(app).post("/api/v1/guardians/gua-1/login").send({});

    expect(list.status).toBe(401);
    expect(create.status).toBe(401);
    expect(login.status).toBe(401);
  });

  it("rejects an invalid token before any permission check runs", async () => {
    const response = await request(app)
      .post("/api/v1/students")
      .set("Authorization", "Bearer placeholder-token")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
