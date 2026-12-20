import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("notices and notifications routes authorization", () => {
  it("requires a session to read notices", async () => {
    const list = await request(app).get("/api/v1/notices");
    const read = await request(app).get("/api/v1/notices/notice-1");

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("requires a session to create, edit, publish or archive", async () => {
    const create = await request(app).post("/api/v1/notices").send({});
    const patch = await request(app).patch("/api/v1/notices/notice-1").send({});
    const publish = await request(app).post("/api/v1/notices/notice-1/publish").send({});
    const archive = await request(app).post("/api/v1/notices/notice-1/archive").send({});

    expect(create.status).toBe(401);
    expect(patch.status).toBe(401);
    expect(publish.status).toBe(401);
    expect(archive.status).toBe(401);
  });

  it("requires a session to read an inbox or mark messages read", async () => {
    const list = await request(app).get("/api/v1/notifications");
    const read = await request(app).post("/api/v1/notifications/notif-1/read").send({});
    const readAll = await request(app).post("/api/v1/notifications/read-all").send({});

    expect(list.status).toBe(401);
    expect(read.status).toBe(401);
    expect(readAll.status).toBe(401);
    expect(list.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects an invalid token before permission checks run", async () => {
    const response = await request(app)
      .post("/api/v1/notices")
      .set("Authorization", "Bearer placeholder-token")
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_TOKEN");
  });
});
