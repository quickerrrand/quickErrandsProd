import { describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { AdminService, PAID_ORDER_STATUSES } from "../src/modules/admin/admin.service";
import { RunnerStatus } from "../src/modules/runners/entities/runner-profile.entity";
import { VendorStatus } from "../src/modules/vendors/entities/vendor.entity";
import { OrderStatus } from "../src/modules/orders/entities/order.entity";

const reason = { reasonCode: "POLICY_VIOLATION" as const, note: "Repeated late deliveries reported" };

const buildService = (record: any) => {
  const manager = {
    transaction: vi.fn().mockImplementation(async (callback) => callback(manager)),
    findOne: vi.fn().mockResolvedValue(record),
    create: vi.fn((_entity, value) => value),
    save: vi.fn().mockImplementation(async (_entity, value) => value),
    update: vi.fn(),
  };
  const runnerRepo = { findOne: vi.fn().mockResolvedValue(record), manager };
  const auditRepo = { manager };
  const storage = { getPresignedDownloadUrl: vi.fn().mockResolvedValue("https://private.example/signed") };
  const authService = { revokeAllSessions: vi.fn(), disconnectSockets: vi.fn() };
  const accountRepo = { manager };
  const vendorRepo = { manager };
  const service = new AdminService(
    auditRepo as any,
    {} as any,
    vendorRepo as any,
    runnerRepo as any,
    {} as any,
    {} as any,
    storage as any,
    accountRepo as any,
    authService as any,
  );
  return { service, manager, storage, authService };
};

const auditCall = (manager: any) => manager.save.mock.calls.find((c: any[]) => c[1]?.action)?.[1];

describe("AdminService runner governance", () => {
  it("requires reasonCode + note and ends gas eligibility on suspension, auditing in the same transaction", async () => {
    const runner = { id: "runner-1", accountId: "acc-1", status: RunnerStatus.APPROVED, isVerified: true, isGasEligible: true, eligibleServices: ["FOOD_AND_DRINKS", "COOKING_GAS"] };
    const { service, manager, authService } = buildService(runner);

    await expect(service.setRunnerStatus("admin-1", "runner-1", RunnerStatus.SUSPENDED, { reasonCode: "OTHER", note: "short" })).rejects.toThrow(BadRequestException);
    const updated = await service.setRunnerStatus("admin-1", "runner-1", RunnerStatus.SUSPENDED, reason, { ip: "10.0.0.1", userAgent: "jest" });

    expect(updated.isGasEligible).toBe(false);
    expect(authService.disconnectSockets).toHaveBeenCalledWith("acc-1");
    expect(updated.eligibleServices).toEqual(["FOOD_AND_DRINKS"]);
    expect(auditCall(manager)).toMatchObject({
      actorId: "admin-1",
      action: "RUNNER_STATUS_SUSPENDED",
      reasonCode: "POLICY_VIOLATION",
      ipAddress: "10.0.0.1",
      beforeState: expect.objectContaining({ isGasEligible: true }),
    });
  });

  it("enforces the runner state machine", async () => {
    const rejected = buildService({ id: "r", status: RunnerStatus.REJECTED });
    await expect(rejected.service.setRunnerStatus("a", "r", RunnerStatus.APPROVED, reason)).rejects.toThrow(ConflictException);

    const pending = buildService({ id: "r", status: RunnerStatus.PENDING_REVIEW });
    await expect(pending.service.setRunnerStatus("a", "r", RunnerStatus.SUSPENDED, reason)).rejects.toThrow(ConflictException);

    const suspended = buildService({ id: "r", status: RunnerStatus.SUSPENDED });
    await expect(suspended.service.setRunnerStatus("a", "r", RunnerStatus.APPROVED, reason)).resolves.toMatchObject({ status: RunnerStatus.APPROVED });
  });

  it("grants gas only with evidence + future expiry to an approved runner", async () => {
    const pending = buildService({ id: "r", status: RunnerStatus.PENDING_REVIEW, isVerified: false });
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await expect(
      pending.service.setRunnerEligibility("a", "r", { services: ["FOOD_AND_DRINKS"], gas: { evidenceKey: "GAS_EVIDENCE/a/x.pdf", expiresAt: future }, ...reason }),
    ).rejects.toThrow("approved and verified");

    const approved = buildService({ id: "r", status: RunnerStatus.APPROVED, isVerified: true });
    await expect(
      approved.service.setRunnerEligibility("a", "r", { services: [], gas: { evidenceKey: "GAS_EVIDENCE/a/x.pdf", expiresAt: new Date(Date.now() - 1000).toISOString() }, ...reason }),
    ).rejects.toThrow("future");

    const saved = await approved.service.setRunnerEligibility("a", "r", {
      services: ["FOOD_AND_DRINKS"],
      gas: { evidenceKey: "GAS_EVIDENCE/a/x.pdf", expiresAt: future },
      ...reason,
    });
    expect(saved).toMatchObject({ isGasEligible: true, eligibleServices: ["FOOD_AND_DRINKS", "COOKING_GAS"], gasEligibilityApprovedBy: "a" });
  });

  it("signs both identity documents for 5 minutes and audits access without the keys", async () => {
    const { service, manager, storage } = buildService({ id: "runner-1", studentIdUrl: "runners/private-id.pdf", nationalIdUrl: "RUNNER_IDENTITY/acc/nin.pdf" });
    await expect(service.getRunnerIdentityDocumentDownload("admin-1", "runner-1")).resolves.toEqual({
      studentId: "https://private.example/signed",
      nationalId: "https://private.example/signed",
      expiresInSeconds: 300,
    });
    expect(storage.getPresignedDownloadUrl).toHaveBeenCalledWith("runners/private-id.pdf", 300);
    expect(JSON.stringify(auditCall(manager))).not.toContain("private-id.pdf");
  });
});

describe("AdminService users and vendors", () => {
  it("suspending a user revokes sessions; self-suspension is refused", async () => {
    const { service, authService, manager } = buildService({ id: "u1", status: "ACTIVE" });
    await expect(service.setUserStatus("u1", "u1", "SUSPENDED", reason, {})).rejects.toThrow(BadRequestException);
    await service.setUserStatus("admin", "u1", "SUSPENDED", reason, {});
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: "u1" }, { status: "SUSPENDED", isActive: false });
    expect(authService.revokeAllSessions).toHaveBeenCalledWith("u1");
  });

  it("vendor approval keeps isVerified in sync and REJECTED is terminal", async () => {
    const pending = buildService({ id: "11111111-1111-4111-8111-111111111111", status: VendorStatus.PENDING, isVerified: false });
    const saved = await pending.service.setVendorStatus("a", "11111111-1111-4111-8111-111111111111", VendorStatus.APPROVED, reason);
    expect(saved).toMatchObject({ status: VendorStatus.APPROVED, isVerified: true });

    const rejected = buildService({ id: "v", status: VendorStatus.REJECTED });
    await expect(rejected.service.setVendorStatus("a", "v", VendorStatus.APPROVED, reason)).rejects.toThrow(ConflictException);
  });

  it("GMV counts paid statuses only", () => {
    expect(PAID_ORDER_STATUSES).toContain(OrderStatus.DELIVERED);
    for (const s of [OrderStatus.CANCELLED, OrderStatus.REJECTED, OrderStatus.EXPIRED, OrderStatus.AWAITING_PAYMENT, OrderStatus.DRAFT]) {
      expect(PAID_ORDER_STATUSES).not.toContain(s);
    }
  });
});
