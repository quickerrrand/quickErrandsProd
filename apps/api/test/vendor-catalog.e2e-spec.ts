import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { ADMIN_REASON, E2E, openAllDay, registerAdmin, registerUser, setupE2E, teardownE2E, TestUser, vendorPayload } from "./helpers/e2e";

describe("Vendor & Catalog E2E Lifecycle", () => {
  let ctx: E2E;
  let owner: TestUser;
  let intruder: TestUser;
  let admin: TestUser;
  let vendorId: string;
  let itemId: string;
  let groupId: string;

  beforeAll(async () => {
    ctx = await setupE2E();
    owner = await registerUser(ctx, "vendor.owner", "Hajiya Bilkisu");
    intruder = await registerUser(ctx, "intruder", "Intruder Dan");
    admin = await registerAdmin(ctx);
  }, 30000);

  afterAll(() => teardownE2E(ctx));

  it("POST /api/v1/vendors creates a PENDING, closed store and grants VENDOR_OWNER role", async () => {
    const res = await request(ctx.http)
      .post("/api/v1/vendors")
      .set("Authorization", `Bearer ${owner.token}`)
      .send(vendorPayload(ctx, { description: "Fresh homemade Nigerian meals", autoAcceptOrders: false }))
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.category).toBe("FOOD_AND_DRINKS");
    expect(res.body.status).toBe("PENDING");
    expect(res.body.isVerified).toBe(false);
    expect(res.body.isOpen).toBe(false);
    vendorId = res.body.id;

    const profileRes = await request(ctx.http).get("/api/v1/auth/me").set("Authorization", `Bearer ${owner.token}`).expect(200);
    expect(profileRes.body.roles).toContain("VENDOR_OWNER");
  });

  it("POST /api/v1/vendors requires acceptance of vendor terms", async () => {
    const { acceptedTermsVersion: _t, ...body } = vendorPayload(ctx);
    await request(ctx.http).post("/api/v1/vendors").set("Authorization", `Bearer ${intruder.token}`).send(body).expect(400);
  });

  it("an unapproved vendor cannot open for business and is hidden from the public", async () => {
    await request(ctx.http)
      .patch(`/api/v1/vendors/${vendorId}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ isOpen: true })
      .expect((r) => expect([400, 403, 409]).toContain(r.status));
    await request(ctx.http).get(`/api/v1/vendors/${vendorId}`).expect(404);
    const list = await request(ctx.http).get(`/api/v1/campuses/${ctx.campus.id}/vendors`).expect(200);
    expect(list.body.find((v: any) => v.id === vendorId)).toBeUndefined();
  });

  it("PATCH /api/v1/admin/vendors/:id/status rejects approval without an audit reason", async () => {
    await request(ctx.http)
      .patch(`/api/v1/admin/vendors/${vendorId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "APPROVED" })
      .expect(400);
    await request(ctx.http)
      .patch(`/api/v1/admin/vendors/${vendorId}/status`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "APPROVED", ...ADMIN_REASON })
      .expect(403);
  });

  it("Super Admin approves the vendor and the owner opens it", async () => {
    const res = await request(ctx.http)
      .patch(`/api/v1/admin/vendors/${vendorId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "APPROVED", ...ADMIN_REASON })
      .expect(200);
    expect(res.body.status).toBe("APPROVED");
    expect(res.body.isVerified).toBe(true);
    await openAllDay(ctx, owner.token, vendorId);
  });

  it("PATCH /api/v1/vendors/:id rejects unauthorized intruder with 403 Forbidden", async () => {
    await request(ctx.http)
      .patch(`/api/v1/vendors/${vendorId}`)
      .set("Authorization", `Bearer ${intruder.token}`)
      .send({ name: "Hacked Kitchen" })
      .expect(403);
  });

  it("PATCH /api/v1/vendors/:id allows vendor owner to update profile", async () => {
    const res = await request(ctx.http)
      .patch(`/api/v1/vendors/${vendorId}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ description: "Updated description: Best local delicacies" })
      .expect(200);

    expect(res.body.description).toBe("Updated description: Best local delicacies");
  });

  it("POST /api/v1/vendors/:vendorId/catalog/items creates an item with integer kobo price", async () => {
    const res = await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Tuwo Shinkafa & Miyan Kuka",
        description: "Served with assorted soft meat",
        priceKobo: 180000, // 1,800 NGN
        isAvailable: true,
      })
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.priceKobo).toBe(180000);
    itemId = res.body.id;
  });

  it("POST /api/v1/vendors/:vendorId/catalog/items rejects intruder with 403", async () => {
    await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${intruder.token}`)
      .send({ name: "Fake Item", priceKobo: 100 })
      .expect(403);
  });

  it("POST /api/v1/vendors/:vendorId/catalog/items rejects negative price with 400 Bad Request", async () => {
    await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Negative Price Item", priceKobo: -100 })
      .expect(400);
  });

  it("POST /api/v1/vendors/:vendorId/catalog/items/:itemId/option-groups creates option group", async () => {
    const res = await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/items/${itemId}/option-groups`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Meat Selection", minSelectable: 1, maxSelectable: 2 })
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.name).toBe("Meat Selection");
    groupId = res.body.id;
  });

  it("POST /api/v1/vendors/:vendorId/catalog/option-groups/:groupId/options creates choice option", async () => {
    const res = await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/option-groups/${groupId}/options`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Extra Goat Meat", priceDeltaKobo: 50000, isAvailable: true })
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.priceDeltaKobo).toBe(50000);
  });

  it("GET /api/v1/campuses/:campusId/vendors lists the approved vendor publicly", async () => {
    const res = await request(ctx.http).get(`/api/v1/campuses/${ctx.campus.id}/vendors`).expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const created = res.body.find((v: any) => v.id === vendorId);
    expect(created).toBeDefined();
    expect(created.category).toBe("FOOD_AND_DRINKS");
    expect(created.isOpenNow).toBe(true);
    // Private compliance/bank data never leaks into the public listing.
    expect(created.documents).toBeUndefined();
    expect(created.bankAccountLast4).toBeUndefined();
  });

  it("GET /api/v1/campuses/:campusId/vendors rejects a malformed campus id with 400", async () => {
    await request(ctx.http).get("/api/v1/campuses/not-a-uuid/vendors").expect(400);
  });

  it("GET /api/v1/vendors/:vendorId/catalog retrieves catalog with options for buyers", async () => {
    const res = await request(ctx.http).get(`/api/v1/vendors/${vendorId}/catalog`).expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const item = res.body.find((i: any) => i.id === itemId);
    expect(item).toBeDefined();
    expect(item.name).toBe("Tuwo Shinkafa & Miyan Kuka");
    expect(item.optionGroups.length).toBeGreaterThan(0);
    expect(item.optionGroups[0].options[0].name).toBe("Extra Goat Meat");
  });

  it("POST /api/v1/uploads/presign returns a server-chosen key for a catalog image", async () => {
    const res = await request(ctx.http)
      .post("/api/v1/uploads/presign")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ purpose: "CATALOG_IMAGE", contentType: "image/webp", fileSizeBytes: 204800 })
      .expect(201);

    expect(res.body).toHaveProperty("uploadUrl");
    expect(res.body).toHaveProperty("key");
    expect(res.body.key).toContain(owner.id);
  });

  it("POST /api/v1/uploads/presign rejects client-chosen bucket/folder and unauthenticated calls", async () => {
    await request(ctx.http)
      .post("/api/v1/uploads/presign")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ purpose: "CATALOG_IMAGE", contentType: "image/webp", fileSizeBytes: 1024, bucketType: "public", folder: "vendors" })
      .expect(400);
    await request(ctx.http)
      .post("/api/v1/uploads/presign")
      .send({ purpose: "CATALOG_IMAGE", contentType: "image/webp", fileSizeBytes: 1024 })
      .expect(401);
    await request(ctx.http).post("/api/v1/uploads/presigned-url").set("Authorization", `Bearer ${owner.token}`).send({}).expect(404);
  });
});
