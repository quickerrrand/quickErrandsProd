import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { ADMIN_REASON, at, E2E, registerAdmin, registerUser, setupE2E, teardownE2E, TestUser } from "./helpers/e2e";

describe("Runner Onboarding, Presence & Gas Safety Gate E2E", () => {
  let ctx: E2E;
  let runner: TestUser;
  let admin: TestUser;
  let runnerId: string;
  const futureIso = () => new Date(Date.now() + 90 * 24 * 3600_000).toISOString();

  beforeAll(async () => {
    ctx = await setupE2E();
    runner = await registerUser(ctx, "runner.candidate", "Aliyu Haruna");
    admin = await registerAdmin(ctx);
  }, 30000);

  afterAll(() => teardownE2E(ctx));

  const eligibility = (body: Record<string, unknown>, token = admin.token) =>
    request(ctx.http)
      .put(`/api/v1/admin/runners/${runnerId}/eligibility`)
      .set("Authorization", `Bearer ${token}`)
      .send({ services: ["FOOD_AND_DRINKS", "SEND_PACKAGE"], ...ADMIN_REASON, ...body });

  it("POST /api/v1/runners/onboard rejects a public URL as the identity document", async () => {
    await request(ctx.http)
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ campusId: ctx.campus.id, vehicleType: "MOTORCYCLE", studentIdUrl: "https://cdn.quickerrand.app/runners/id.jpg" })
      .expect(400);
  });

  it("POST /api/v1/runners/onboard creates a runner profile with isGasEligible strictly FALSE", async () => {
    const res = await request(ctx.http)
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ campusId: ctx.campus.id, vehicleType: "MOTORCYCLE", studentIdUrl: "runners/student_id.pdf" })
      .expect(201);

    runnerId = res.body.id;
    // PRODUCT INVARIANT: signing up is never gas qualification.
    expect(res.body.isGasEligible).toBe(false);
    expect(res.body.eligibleServices).not.toContain("COOKING_GAS");
    expect(res.body.status).toBe("PENDING_REVIEW");
    expect(res.body.studentIdUrl).toBeUndefined();
  });

  it("PATCH /api/v1/runners/me/status blocks unapproved runner from going online", async () => {
    await request(ctx.http)
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ isOnline: true })
      .expect(403);
  });

  it("PUT /api/v1/admin/runners/:id/eligibility rejects non-admin with 403", async () => {
    await eligibility({ gas: { evidenceKey: "GAS_EVIDENCE/x/y.pdf", expiresAt: futureIso() } }, runner.token).expect(403);
  });

  it("PATCH /api/v1/admin/runners/:id/status requires an audit reason", async () => {
    await request(ctx.http)
      .patch(`/api/v1/admin/runners/${runnerId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "APPROVED" })
      .expect(400);
    await request(ctx.http)
      .patch(`/api/v1/admin/runners/${runnerId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "APPROVED", reasonCode: "VERIFICATION_PASSED", note: "too short" })
      .expect(400);
  });

  it("PATCH /api/v1/admin/runners/:id/status allows Super Admin to approve runner (gas stays off)", async () => {
    const res = await request(ctx.http)
      .patch(`/api/v1/admin/runners/${runnerId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "APPROVED", ...ADMIN_REASON })
      .expect(200);

    expect(res.body.status).toBe("APPROVED");
    expect(res.body.isVerified).toBe(true);
    expect(res.body.isGasEligible).toBe(false);
  });

  it("PATCH /api/v1/runners/me/status requires a location before going online", async () => {
    await request(ctx.http)
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ isOnline: true })
      .expect(400);
  });

  it("POST /api/v1/runners/me/location updates runner GPS location in PostGIS", async () => {
    const p = at(ctx, 0.001, 0.001);
    const res = await request(ctx.http)
      .post("/api/v1/runners/me/location")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ latitude: p.lat, longitude: p.lng, accuracyMeters: 5.0 })
      .expect(200);

    expect(res.body.success).toBe(true);
  });

  it("PATCH /api/v1/runners/me/status allows approved runner to go online", async () => {
    const res = await request(ctx.http)
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ isOnline: true })
      .expect(200);

    expect(res.body.isOnline).toBe(true);
  });

  it("gas eligibility cannot be granted without private evidence and a future expiry", async () => {
    await eligibility({ gas: { evidenceKey: "https://example.com/cert.pdf", expiresAt: futureIso() } }).expect(400);
    await eligibility({ gas: { evidenceKey: "GAS_EVIDENCE/x/y.pdf", expiresAt: new Date(Date.now() - 1000).toISOString() } }).expect(400);
    await eligibility({ services: ["COOKING_GAS"] }).expect(400);
    // The old unaudited toggle is gone.
    await request(ctx.http)
      .patch(`/api/v1/admin/runners/${runnerId}/gas-eligibility`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isEligible: true })
      .expect(404);
  });

  it("PUT /api/v1/admin/runners/:id/eligibility grants an explicit, expiring Cooking Gas approval", async () => {
    const expiresAt = futureIso();
    const res = await eligibility({ gas: { evidenceKey: `GAS_EVIDENCE/${admin.id}/cert.pdf`, expiresAt } }).expect(200);

    expect(res.body.isGasEligible).toBe(true);
    expect(res.body.eligibleServices).toEqual(expect.arrayContaining(["FOOD_AND_DRINKS", "SEND_PACKAGE", "COOKING_GAS"]));
    expect(new Date(res.body.gasEligibilityExpiresAt).toISOString()).toBe(expiresAt);

    const profileRes = await request(ctx.http).get("/api/v1/runners/me/profile").set("Authorization", `Bearer ${runner.token}`).expect(200);
    expect(profileRes.body.isGasEligible).toBe(true);
    expect(profileRes.body.gasEligibilityApprovedBy).toBe(admin.id);
    expect(profileRes.body.gasEligibilityEvidenceKey).toBeUndefined();

    const audit = await request(ctx.http)
      .get("/api/v1/admin/audit-logs?resourceType=RUNNER&limit=100")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(audit.body.data.some((l: any) => l.action === "RUNNER_ELIGIBILITY_SET" && l.resourceId === runnerId)).toBe(true);
  });

  it("PUT /api/v1/admin/runners/:id/eligibility without gas revokes it", async () => {
    const res = await eligibility({}).expect(200);
    expect(res.body.isGasEligible).toBe(false);
    expect(res.body.eligibleServices).not.toContain("COOKING_GAS");
  });
});
