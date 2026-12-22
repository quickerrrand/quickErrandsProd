import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { AdminService } from "../src/modules/admin/admin.service";
import { RunnerStatus } from "../src/modules/runners/entities/runner-profile.entity";

const buildService = (runner: any) => {
  const runnerRepo = { findOne: vi.fn().mockResolvedValue(runner), save: vi.fn().mockImplementation(async (value) => value) };
  const auditRepo = { create: vi.fn((value) => value), save: vi.fn().mockImplementation(async (value) => value) };
  const manager = {
    transaction: vi.fn().mockImplementation(async (callback) => callback(manager)),
    findOne: vi.fn().mockResolvedValue(runner),
    create: vi.fn((_entity, value) => value),
    save: vi.fn().mockImplementation(async (_entity, value) => value),
  };
  (runnerRepo as any).manager = manager;
  const storage = { getPresignedDownloadUrl: vi.fn().mockResolvedValue("https://private.example/signed") };
  const service = new AdminService(
    auditRepo as any,
    {} as any,
    {} as any,
    runnerRepo as any,
    {} as any,
    {} as any,
    storage as any,
  );
  return { service, runnerRepo, auditRepo, manager, storage };
};

describe("AdminService runner governance", () => {
  it("requires a reason to suspend and revokes gas eligibility with an audit entry", async () => {
    const runner = { id: "runner-1", status: RunnerStatus.APPROVED, isVerified: true, isGasEligible: true, gasEligibilityApprovedBy: "old-admin", gasEligibilityApprovedAt: new Date() };
    const { service, manager } = buildService(runner);

    await expect(service.setRunnerStatus("admin-1", "runner-1", RunnerStatus.SUSPENDED)).rejects.toThrow(BadRequestException);
    const updated = await service.setRunnerStatus("admin-1", "runner-1", RunnerStatus.SUSPENDED, "Document needs review");

    expect(updated.isGasEligible).toBe(false);
    expect(manager.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      actorId: "admin-1", action: "RUNNER_STATUS_SUSPENDED", beforeState: expect.objectContaining({ isGasEligible: true }),
    }));
  });

  it("only grants gas eligibility to an approved and verified runner and records the reason", async () => {
    const { service, manager } = buildService({ id: "runner-1", status: RunnerStatus.PENDING_REVIEW, isVerified: false, isGasEligible: false });
    await expect(service.setRunnerGasEligibility("admin-1", "runner-1", true, "Safety certified")).rejects.toThrow("approved and verified");
    expect(manager.save).not.toHaveBeenCalled();
  });

  it("creates a 5-minute document link and audits access without logging the key", async () => {
    const { service, auditRepo, storage } = buildService({ id: "runner-1", studentIdUrl: "runners/private-id.pdf" });
    await expect(service.getRunnerIdentityDocumentDownload("admin-1", "runner-1")).resolves.toEqual({ downloadUrl: "https://private.example/signed", expiresInSeconds: 300 });
    expect(storage.getPresignedDownloadUrl).toHaveBeenCalledWith("runners/private-id.pdf", 300);
    expect(auditRepo.save).toHaveBeenCalledWith(expect.not.objectContaining({ afterState: expect.objectContaining({ studentIdUrl: expect.anything() }) }));
  });
});
