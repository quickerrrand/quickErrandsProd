import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { Repository } from "typeorm";
import { RunnerService } from "../src/modules/runners/runner.service";
import { RunnerProfile, RunnerStatus, VehicleType } from "../src/modules/runners/entities/runner-profile.entity";
import { RunnerPresence } from "../src/modules/runners/entities/runner-presence.entity";
import { Campus } from "../src/modules/campus/entities/campus.entity";
import { AccountRole, AccountRoleType } from "../src/modules/auth/entities/account-role.entity";

describe("RunnerService", () => {
  let service: RunnerService;
  let runnerRepo: Partial<Repository<RunnerProfile>>;
  let presenceRepo: Partial<Repository<RunnerPresence>>;
  let campusRepo: Partial<Repository<Campus>>;
  let roleRepo: Partial<Repository<AccountRole>>;

  beforeEach(() => {
    runnerRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    presenceRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };
    campusRepo = {
      findOne: vi.fn(),
    };
    roleRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn(),
    };

    service = new RunnerService(
      runnerRepo as Repository<RunnerProfile>,
      presenceRepo as Repository<RunnerPresence>,
      campusRepo as Repository<Campus>,
      roleRepo as Repository<AccountRole>,
    );
  });

  it("should onboard a runner with isGasEligible strictly FALSE by default", async () => {
    (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
    (runnerRepo.findOne as any).mockResolvedValue(null);
    (runnerRepo.create as any).mockImplementation((dto: any) => ({
      ...dto,
      id: "runner-1",
      isGasEligible: false,
      status: RunnerStatus.PENDING_REVIEW,
    }));
    (runnerRepo.save as any).mockImplementation(async (r: any) => r);
    (presenceRepo.create as any).mockImplementation((p: any) => p);
    (presenceRepo.save as any).mockResolvedValue({});
    (roleRepo.findOne as any).mockResolvedValue(null);
    (roleRepo.create as any).mockImplementation((r: any) => r);
    (roleRepo.save as any).mockResolvedValue({});

    const result = await service.onboardRunner("account-1", {
      campusId: "campus-1",
      vehicleType: VehicleType.BICYCLE,
      studentIdUrl: "runners/student_id.pdf",
    });

    expect(result).toHaveProperty("id", "runner-1");
    // SAFETY INVARIANT: Cooking Gas MUST be false on signup
    expect(result.isGasEligible).toBe(false);
    expect(result.status).toBe(RunnerStatus.PENDING_REVIEW);
    expect(roleRepo.save).toHaveBeenCalled();
  });

  it("should prevent unapproved runner from toggling online", async () => {
    (runnerRepo.findOne as any).mockResolvedValue({
      id: "runner-1",
      accountId: "account-1",
      status: RunnerStatus.PENDING_REVIEW, // Not yet APPROVED
    });

    await expect(
      service.setOnlineStatus("account-1", true),
    ).rejects.toThrow(ForbiddenException);
  });

  it("should allow approved runner to go online", async () => {
    (runnerRepo.findOne as any).mockResolvedValue({
      id: "runner-1",
      accountId: "account-1",
      status: RunnerStatus.APPROVED,
    });
    (presenceRepo.findOne as any).mockResolvedValue({
      runnerId: "runner-1",
      isOnline: false,
    });
    (presenceRepo.save as any).mockImplementation(async (p: any) => p);

    const result = await service.setOnlineStatus("account-1", true);
    expect(result.isOnline).toBe(true);
  });

  it("requires exactly one opaque private runner identity object key", async () => {
    await expect(service.onboardRunner("account-1", {
      campusId: "campus-1",
      vehicleType: VehicleType.BICYCLE,
      studentIdUrl: "https://cdn.example/runners/id.pdf",
    })).rejects.toThrow(BadRequestException);

    await expect(service.onboardRunner("account-1", {
      campusId: "campus-1",
      vehicleType: VehicleType.BICYCLE,
      studentIdUrl: "runners/student_id.pdf",
      nationalIdUrl: "runners/national_id.pdf",
    })).rejects.toThrow("exactly one identity document");
  });

  it("stores a national identity key canonically in the existing student field", async () => {
    (campusRepo.findOne as any).mockResolvedValue({ id: "campus-1", isActive: true });
    (runnerRepo.findOne as any).mockResolvedValue(null);
    (runnerRepo.create as any).mockImplementation((dto: any) => ({ ...dto, id: "runner-1" }));
    (runnerRepo.save as any).mockImplementation(async (r: any) => r);
    (presenceRepo.create as any).mockImplementation((p: any) => p);
    (presenceRepo.save as any).mockResolvedValue({});
    (roleRepo.findOne as any).mockResolvedValue({});

    const result = await service.onboardRunner("account-1", {
      campusId: "campus-1",
      vehicleType: VehicleType.BICYCLE,
      nationalIdUrl: "runners/national_id.pdf",
    });
    expect(result.studentIdUrl).toBe("runners/national_id.pdf");
    expect(result.nationalIdUrl).toBe("runners/national_id.pdf");
  });
});
