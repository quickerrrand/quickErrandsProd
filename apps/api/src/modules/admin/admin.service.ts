import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { AuditLog } from "./entities/audit-log.entity";
import { Campus } from "../campus/entities/campus.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { RunnerPresence } from "../runners/entities/runner-presence.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { StorageService } from "../../common/storage/storage.service";

export interface DashboardStats {
  campusesCount: number;
  vendorsCount: number;
  approvedRunnersCount: number;
  onlineRunnersCount: number;
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  totalGmvKobo: number;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
    @InjectRepository(Campus)
    private readonly campusRepo: Repository<Campus>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(RunnerProfile)
    private readonly runnerRepo: Repository<RunnerProfile>,
    @InjectRepository(RunnerPresence)
    private readonly presenceRepo: Repository<RunnerPresence>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    private readonly storageService: StorageService,
  ) {}

  async recordAuditLog(entry: {
    actorId?: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    beforeState?: any;
    afterState?: any;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<AuditLog> {
    const log = this.auditRepo.create(entry);
    return this.auditRepo.save(log);
  }

  async getAuditLogs(page = 1, limit = 20, resourceType?: string): Promise<{ data: AuditLog[]; total: number }> {
    const qb = this.auditRepo.createQueryBuilder("audit").orderBy("audit.created_at", "DESC");

    if (resourceType) {
      qb.where("audit.resource_type = :resourceType", { resourceType });
    }

    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async getDashboardStats(): Promise<DashboardStats> {
    const [campusesCount, vendorsCount, approvedRunnersCount, onlineRunnersCount, totalOrdersCount, deliveredOrdersCount] =
      await Promise.all([
        this.campusRepo.count({ where: { isActive: true } }),
        this.vendorRepo.count(),
        this.runnerRepo.count({ where: { status: RunnerStatus.APPROVED } }),
        this.presenceRepo.count({ where: { isOnline: true } }),
        this.orderRepo.count(),
        this.orderRepo.count({ where: { status: OrderStatus.DELIVERED } }),
      ]);

    const gmvResult = await this.orderRepo
      .createQueryBuilder("order")
      .select("SUM(order.total_kobo)", "totalGmv")
      .where("order.status != :cancelled", { cancelled: OrderStatus.CANCELLED })
      .getRawOne();

    const totalGmvKobo = parseInt(gmvResult?.totalGmv || "0", 10);

    return {
      campusesCount,
      vendorsCount,
      approvedRunnersCount,
      onlineRunnersCount,
      totalOrdersCount,
      deliveredOrdersCount,
      totalGmvKobo,
    };
  }

  async listPendingRunners(): Promise<RunnerProfile[]> {
    return this.runnerRepo.find({
      where: { status: RunnerStatus.PENDING_REVIEW },
      relations: ["account"],
      order: { createdAt: "ASC" },
    });
  }

  async setRunnerStatus(
    adminId: string,
    runnerId: string,
    status: RunnerStatus,
    reason?: string,
  ): Promise<RunnerProfile> {
    if ((status === RunnerStatus.REJECTED || status === RunnerStatus.SUSPENDED) && !reason?.trim()) {
      throw new BadRequestException("A nonempty reason is required when rejecting or suspending a runner");
    }

    return this.runnerRepo.manager.transaction((manager) =>
      this.updateRunnerStatusInTransaction(manager, adminId, runnerId, status, reason),
    );
  }

  async setRunnerGasEligibility(
    adminId: string,
    runnerId: string,
    isEligible: boolean,
    reason: string,
  ): Promise<RunnerProfile> {
    if (!reason?.trim()) {
      throw new BadRequestException("A nonempty reason is required to change gas eligibility");
    }
    return this.runnerRepo.manager.transaction((manager) =>
      this.updateRunnerGasEligibilityInTransaction(manager, adminId, runnerId, isEligible, reason),
    );
  }

  async getRunnerIdentityDocumentDownload(adminId: string, runnerId: string): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
    const runner = await this.findRunner(runnerId);
    if (!runner.studentIdUrl?.startsWith("runners/")) {
      throw new BadRequestException("The runner identity document is not available for secure download");
    }
    const downloadUrl = await this.storageService.getPresignedDownloadUrl(runner.studentIdUrl, 300);
    await this.recordAuditLog({
      actorId: adminId,
      actorRole: "SUPER_ADMIN",
      action: "RUNNER_IDENTITY_DOCUMENT_DOWNLOAD",
      resourceType: "RUNNER",
      resourceId: runner.id,
      beforeState: { identityDocumentAccessed: false },
      afterState: { identityDocumentAccessed: true, expiresInSeconds: 300 },
    });
    return { downloadUrl, expiresInSeconds: 300 };
  }

  private async findRunner(runnerId: string, manager?: EntityManager): Promise<RunnerProfile> {
    const runner = await (manager
      ? manager.findOne(RunnerProfile, { where: [{ id: runnerId }, { accountId: runnerId }] })
      : this.runnerRepo.findOne({ where: [{ id: runnerId }, { accountId: runnerId }] }));
    if (!runner) {
      throw new NotFoundException(`Runner ${runnerId} not found`);
    }
    return runner;
  }

  private runnerState(runner: RunnerProfile): Record<string, unknown> {
    return {
      status: runner.status,
      isVerified: runner.isVerified,
      isGasEligible: runner.isGasEligible,
      gasEligibilityApprovedBy: runner.gasEligibilityApprovedBy,
      gasEligibilityApprovedAt: runner.gasEligibilityApprovedAt,
    };
  }

  private async updateRunnerStatusInTransaction(
    manager: EntityManager,
    adminId: string,
    runnerId: string,
    status: RunnerStatus,
    reason?: string,
  ): Promise<RunnerProfile> {
    const runner = await this.findRunner(runnerId, manager);
    const beforeState = this.runnerState(runner);
    runner.status = status;
    runner.isVerified = status === RunnerStatus.APPROVED;
    if (status === RunnerStatus.REJECTED || status === RunnerStatus.SUSPENDED) {
      runner.isGasEligible = false;
      runner.gasEligibilityApprovedBy = undefined;
      runner.gasEligibilityApprovedAt = undefined;
    }
    const saved = await manager.save(RunnerProfile, runner);
    const audit = manager.create(AuditLog, {
      actorId: adminId,
      actorRole: "SUPER_ADMIN",
      action: `RUNNER_STATUS_${status}`,
      resourceType: "RUNNER",
      resourceId: saved.id,
      beforeState,
      afterState: { ...this.runnerState(saved), reason: reason?.trim() },
    });
    await manager.save(AuditLog, audit);
    return saved;
  }

  private async updateRunnerGasEligibilityInTransaction(
    manager: EntityManager,
    adminId: string,
    runnerId: string,
    isEligible: boolean,
    reason: string,
  ): Promise<RunnerProfile> {
    const runner = await this.findRunner(runnerId, manager);
    if (isEligible && (runner.status !== RunnerStatus.APPROVED || !runner.isVerified)) {
      throw new BadRequestException("Only approved and verified runners may be granted gas eligibility");
    }
    const beforeState = this.runnerState(runner);
    runner.isGasEligible = isEligible;
    runner.gasEligibilityApprovedBy = isEligible ? adminId : undefined;
    runner.gasEligibilityApprovedAt = isEligible ? new Date() : undefined;
    const saved = await manager.save(RunnerProfile, runner);
    const audit = manager.create(AuditLog, {
      actorId: adminId,
      actorRole: "SUPER_ADMIN",
      action: isEligible ? "RUNNER_GAS_ELIGIBILITY_GRANTED" : "RUNNER_GAS_ELIGIBILITY_REVOKED",
      resourceType: "RUNNER",
      resourceId: saved.id,
      beforeState,
      afterState: { ...this.runnerState(saved), reason: reason.trim() },
    });
    await manager.save(AuditLog, audit);
    return saved;
  }

  async listPendingVendors(): Promise<Vendor[]> {
    return this.vendorRepo.find({
      where: { isVerified: false },
      order: { createdAt: "ASC" },
    });
  }

  async verifyVendor(adminId: string, vendorId: string, isVerified: boolean, note?: string): Promise<Vendor> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorId);
    const vendor = await this.vendorRepo.findOne({ where: isUuid ? { id: vendorId } : { slug: vendorId } });
    if (!vendor) {
      throw new (await import("@nestjs/common")).NotFoundException(`Vendor ${vendorId} not found`);
    }

    const beforeState = { isVerified: vendor.isVerified };
    vendor.isVerified = isVerified;
    const saved = await this.vendorRepo.save(vendor);

    await this.recordAuditLog({
      actorId: adminId,
      actorRole: "SUPER_ADMIN",
      action: isVerified ? "VENDOR_VERIFIED" : "VENDOR_REJECTED",
      resourceType: "VENDOR",
      resourceId: vendor.id,
      beforeState,
      afterState: { isVerified: saved.isVerified, note },
    });

    return saved;
  }
}
