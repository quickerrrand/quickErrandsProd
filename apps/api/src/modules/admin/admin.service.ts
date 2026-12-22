import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { AuditLog } from "./entities/audit-log.entity";
import { Campus } from "../campus/entities/campus.entity";
import { Vendor, VendorStatus } from "../vendors/entities/vendor.entity";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { RunnerPresence } from "../runners/entities/runner-presence.entity";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { Account } from "../auth/entities/account.entity";
import { AuthService } from "../auth/auth.service";
import { StorageService } from "../../common/storage/storage.service";
import { AdminReasonCode, RunnerEligibilityDto } from "./dto/admin.dto";

export interface DashboardStats {
  campusesCount: number;
  vendorsCount: number;
  approvedRunnersCount: number;
  onlineRunnersCount: number;
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  totalGmvKobo: number;
  currency: "NGN";
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export interface AdminReason {
  reasonCode: AdminReasonCode;
  note: string;
}

export interface AuditLogView {
  id: string;
  actor: { id: string; fullName: string; email: string } | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reasonCode: string | null;
  note: string | null;
  ipAddress: string | null;
  ip: string | null;
  beforeState: unknown;
  afterState: unknown;
  createdAt: Date;
}

/** Orders whose payment was captured and not reversed by cancellation. */
export const PAID_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PAYMENT_CONFIRMED,
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.PACKING,
  OrderStatus.READY_FOR_PICKUP,
  OrderStatus.RUNNER_ASSIGNED,
  OrderStatus.IN_TRANSIT,
  OrderStatus.DELIVERED,
];

/** Allowed admin transitions. REJECTED is terminal (a runner re-applies through onboarding). */
const RUNNER_TRANSITIONS: Record<RunnerStatus, RunnerStatus[]> = {
  [RunnerStatus.PENDING_REVIEW]: [RunnerStatus.APPROVED, RunnerStatus.REJECTED],
  [RunnerStatus.APPROVED]: [RunnerStatus.SUSPENDED],
  [RunnerStatus.SUSPENDED]: [RunnerStatus.APPROVED], // explicit reinstatement, reason required like every change
  [RunnerStatus.REJECTED]: [],
};

const VENDOR_TRANSITIONS: Record<VendorStatus, VendorStatus[]> = {
  [VendorStatus.PENDING]: [VendorStatus.APPROVED, VendorStatus.REJECTED],
  [VendorStatus.APPROVED]: [VendorStatus.SUSPENDED],
  [VendorStatus.SUSPENDED]: [VendorStatus.APPROVED],
  [VendorStatus.REJECTED]: [],
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDENTITY_KEY_PREFIXES = ["RUNNER_IDENTITY/", "runners/"];
const DOCUMENT_URL_TTL_SECONDS = 300;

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
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    private readonly authService: AuthService,
  ) {}

  // ---------------------------------------------------------------- audit

  /** Writes an audit row with the caller's EntityManager so it commits or rolls back with the change. */
  async recordAuditLog(
    em: EntityManager,
    entry: {
      actorId?: string;
      actorRole: string;
      action: string;
      resourceType: string;
      resourceId: string;
      beforeState?: unknown;
      afterState?: unknown;
      reason?: AdminReason;
      meta?: RequestMeta;
    },
  ): Promise<AuditLog> {
    const { reason, meta, ...rest } = entry;
    return em.save(
      AuditLog,
      em.create(AuditLog, {
        ...rest,
        reasonCode: reason?.reasonCode,
        note: reason?.note.trim(),
        ipAddress: meta?.ip?.slice(0, 45),
        userAgent: meta?.userAgent?.slice(0, 512),
      }),
    );
  }

  async getAuditLogs(page = 1, limit = 20, resourceType?: string): Promise<{ data: AuditLogView[]; total: number }> {
    const take = Math.min(Math.max(limit, 1), 100);
    const qb = this.auditRepo
      .createQueryBuilder("audit")
      .leftJoin("audit.actor", "actor")
      .addSelect(["actor.id", "actor.fullName", "actor.email"])
      .orderBy("audit.createdAt", "DESC") // property path: skip/take + join breaks on column names
      .skip((Math.max(page, 1) - 1) * take)
      .take(take);
    if (resourceType) qb.where("audit.resource_type = :resourceType", { resourceType });

    const [rows, total] = await qb.getManyAndCount();
    return {
      total,
      data: rows.map((row) => ({
        id: row.id,
        actor: row.actor ? { id: row.actor.id, fullName: row.actor.fullName, email: row.actor.email } : null,
        actorName: row.actor?.fullName ?? null,
        actorEmail: row.actor?.email ?? null,
        actorRole: row.actorRole,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        reasonCode: row.reasonCode ?? null,
        note: row.note ?? null,
        ipAddress: row.ipAddress ?? null,
        ip: row.ipAddress ?? null,
        beforeState: row.beforeState ?? null,
        afterState: row.afterState ?? null,
        createdAt: row.createdAt,
      })),
    };
  }

  // ---------------------------------------------------------------- dashboard

  async getDashboardStats(): Promise<DashboardStats> {
    const [campusesCount, vendorsCount, approvedRunnersCount, onlineRunnersCount, totalOrdersCount, deliveredOrdersCount] =
      await Promise.all([
        this.campusRepo.count({ where: { isActive: true } }),
        this.vendorRepo.count({ where: { status: VendorStatus.APPROVED } }),
        this.runnerRepo.count({ where: { status: RunnerStatus.APPROVED } }),
        this.presenceRepo.count({ where: { isOnline: true } }),
        this.orderRepo.count(),
        this.orderRepo.count({ where: { status: OrderStatus.DELIVERED } }),
      ]);

    // GMV counts only captured orders; drafts, unpaid, cancelled, rejected and expired orders are excluded.
    const gmvResult = await this.orderRepo
      .createQueryBuilder("order")
      .select("COALESCE(SUM(order.total_kobo), 0)", "totalGmv")
      .where("order.status IN (:...paid)", { paid: PAID_ORDER_STATUSES })
      .andWhere("order.currency = 'NGN'")
      .getRawOne();

    return {
      campusesCount,
      vendorsCount,
      approvedRunnersCount,
      onlineRunnersCount,
      totalOrdersCount,
      deliveredOrdersCount,
      totalGmvKobo: Number(gmvResult?.totalGmv ?? 0),
      currency: "NGN",
    };
  }

  // ---------------------------------------------------------------- users

  async listUsers(search: string | undefined, page: number, limit: number) {
    const qb = this.accountRepo
      .createQueryBuilder("account")
      .leftJoinAndSelect("account.roles", "role")
      .orderBy("account.createdAt", "DESC") // property path: skip/take + join breaks on column names
      .skip((page - 1) * limit)
      .take(limit);
    const term = search?.trim();
    if (term) {
      qb.where("(account.full_name ILIKE :term OR account.email ILIKE :term OR account.phone ILIKE :term)", {
        term: `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
      });
    }
    const [rows, total] = await qb.getManyAndCount();
    return {
      total,
      data: rows.map((a) => ({
        id: a.id,
        fullName: a.fullName,
        email: a.email,
        phone: a.phone,
        status: a.status,
        phoneVerified: Boolean(a.phoneVerifiedAt),
        roles: (a.roles ?? []).map((r) => r.role),
        createdAt: a.createdAt,
      })),
    };
  }

  async setUserStatus(
    adminId: string,
    accountId: string,
    status: "ACTIVE" | "SUSPENDED",
    reason: AdminReason,
    meta: RequestMeta,
  ): Promise<{ id: string; status: string }> {
    if (adminId === accountId) throw new BadRequestException("You cannot change your own account status");
    await this.accountRepo.manager.transaction(async (em) => {
      const account = await em.findOne(Account, { where: { id: accountId }, lock: { mode: "pessimistic_write" } });
      if (!account) throw new NotFoundException("User not found");
      if (account.status === "DELETED") throw new ConflictException("Deleted accounts cannot be changed");
      if (account.status === status) return;
      await em.update(Account, { id: accountId }, { status, isActive: status === "ACTIVE" });
      await this.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: `USER_STATUS_${status}`,
        resourceType: "ACCOUNT",
        resourceId: accountId,
        beforeState: { status: account.status },
        afterState: { status },
        reason,
        meta,
      });
    });
    if (status === "SUSPENDED") await this.authService.revokeAllSessions(accountId);
    return { id: accountId, status };
  }

  // ---------------------------------------------------------------- runners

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
    reason: AdminReason,
    meta: RequestMeta = {},
  ): Promise<RunnerProfile> {
    this.assertReason(reason);
    const result = await this.runnerRepo.manager.transaction(async (em) => {
      const runner = await this.findRunner(runnerId, em);
      if (!RUNNER_TRANSITIONS[runner.status]?.includes(status)) {
        throw new ConflictException(`Runner cannot move from ${runner.status} to ${status}`);
      }
      const beforeState = this.runnerState(runner);
      runner.status = status;
      runner.isVerified = status === RunnerStatus.APPROVED;
      if (status !== RunnerStatus.APPROVED) {
        // Any loss of approval also ends gas eligibility; it must be re-granted explicitly.
        runner.isGasEligible = false;
        runner.gasEligibilityApprovedBy = null;
        runner.gasEligibilityApprovedAt = undefined;
        runner.gasEligibilityExpiresAt = null;
        runner.eligibleServices = (runner.eligibleServices ?? []).filter((s) => s !== "COOKING_GAS");
      }
      const saved = await em.save(RunnerProfile, runner);
      await this.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: `RUNNER_STATUS_${status}`,
        resourceType: "RUNNER",
        resourceId: saved.id,
        beforeState,
        afterState: this.runnerState(saved),
        reason,
        meta,
      });
      return saved;
    });
    // A suspended/rejected runner must stop receiving live offers immediately.
    if (status !== RunnerStatus.APPROVED && result.accountId) this.authService.disconnectSockets(result.accountId);
    return result;
  }

  /** Sets per-service eligibility. Gas needs evidence, a future expiry and an approved runner; it is never implied. */
  async setRunnerEligibility(
    adminId: string,
    runnerId: string,
    dto: RunnerEligibilityDto,
    meta: RequestMeta = {},
  ): Promise<RunnerProfile> {
    const reason = { reasonCode: dto.reasonCode, note: dto.note };
    this.assertReason(reason);
    if (dto.gas) {
      const expiresAt = new Date(dto.gas.expiresAt);
      if (!(expiresAt.getTime() > Date.now())) throw new BadRequestException("Gas eligibility expiry must be in the future");
      if (!dto.gas.evidenceKey.startsWith("GAS_EVIDENCE/")) {
        throw new BadRequestException("Gas evidence must be a GAS_EVIDENCE upload");
      }
    }

    return this.runnerRepo.manager.transaction(async (em) => {
      const runner = await this.findRunner(runnerId, em);
      if (runner.status !== RunnerStatus.APPROVED || !runner.isVerified) {
        throw new BadRequestException("Only approved and verified runners may be granted service eligibility");
      }
      const beforeState = this.runnerState(runner);
      runner.eligibleServices = dto.gas ? [...dto.services, "COOKING_GAS"] : [...dto.services];
      runner.isGasEligible = Boolean(dto.gas);
      runner.gasEligibilityEvidenceKey = dto.gas?.evidenceKey ?? null;
      runner.gasEligibilityExpiresAt = dto.gas ? new Date(dto.gas.expiresAt) : null;
      runner.gasEligibilityApprovedBy = dto.gas ? adminId : null;
      runner.gasEligibilityApprovedAt = dto.gas ? new Date() : undefined;
      const saved = await em.save(RunnerProfile, runner);
      await this.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: "RUNNER_ELIGIBILITY_SET",
        resourceType: "RUNNER",
        resourceId: saved.id,
        beforeState,
        afterState: this.runnerState(saved),
        reason,
        meta,
      });
      return saved;
    });
  }

  /** Short-lived signed URLs for the runner's private identity documents; every access is audited. */
  async getRunnerIdentityDocumentDownload(
    adminId: string,
    runnerId: string,
    meta: RequestMeta = {},
  ): Promise<{ studentId: string | null; nationalId: string | null; expiresInSeconds: number }> {
    const runner = await this.findRunner(runnerId);
    const sign = (key?: string | null) =>
      key && IDENTITY_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
        ? this.storageService.getPresignedDownloadUrl(key, DOCUMENT_URL_TTL_SECONDS)
        : Promise.resolve(null);
    const [studentId, nationalId] = await Promise.all([sign(runner.studentIdUrl), sign(runner.nationalIdUrl)]);
    if (!studentId && !nationalId) {
      throw new BadRequestException("The runner identity document is not available for secure download");
    }
    await this.recordAuditLog(this.auditRepo.manager, {
      actorId: adminId,
      actorRole: "SUPER_ADMIN",
      action: "RUNNER_IDENTITY_DOCUMENT_DOWNLOAD",
      resourceType: "RUNNER",
      resourceId: runner.id,
      afterState: { studentId: Boolean(studentId), nationalId: Boolean(nationalId), expiresInSeconds: DOCUMENT_URL_TTL_SECONDS },
      meta,
    });
    return { studentId, nationalId, expiresInSeconds: DOCUMENT_URL_TTL_SECONDS };
  }

  // ---------------------------------------------------------------- vendors

  async listPendingVendors(): Promise<Vendor[]> {
    return this.vendorRepo.find({
      where: { status: VendorStatus.PENDING },
      order: { createdAt: "ASC" },
    });
  }

  async setVendorStatus(
    adminId: string,
    vendorId: string,
    status: VendorStatus,
    reason: AdminReason,
    meta: RequestMeta = {},
  ): Promise<Vendor> {
    this.assertReason(reason);
    return this.vendorRepo.manager.transaction(async (em) => {
      const vendor = await em.findOne(Vendor, {
        where: UUID_RE.test(vendorId) ? { id: vendorId } : { slug: vendorId },
        lock: { mode: "pessimistic_write" },
      });
      if (!vendor) throw new NotFoundException("Vendor not found");
      if (!VENDOR_TRANSITIONS[vendor.status]?.includes(status)) {
        throw new ConflictException(`Vendor cannot move from ${vendor.status} to ${status}`);
      }
      const beforeState = { status: vendor.status, isVerified: vendor.isVerified };
      vendor.status = status;
      vendor.isVerified = status === VendorStatus.APPROVED;
      const saved = await em.save(Vendor, vendor);
      await this.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: `VENDOR_STATUS_${status}`,
        resourceType: "VENDOR",
        resourceId: saved.id,
        beforeState,
        afterState: { status: saved.status, isVerified: saved.isVerified },
        reason,
        meta,
      });
      return saved;
    });
  }

  // ---------------------------------------------------------------- helpers

  private assertReason(reason: AdminReason | undefined): void {
    if (!reason?.reasonCode || !reason.note || reason.note.trim().length < 10) {
      throw new BadRequestException("A reasonCode and a note of at least 10 characters are required");
    }
  }

  private async findRunner(runnerId: string, manager?: EntityManager): Promise<RunnerProfile> {
    const where = [{ id: runnerId }, { accountId: runnerId }];
    const runner = await (manager
      ? manager.findOne(RunnerProfile, { where, lock: { mode: "pessimistic_write" } })
      : this.runnerRepo.findOne({ where }));
    if (!runner) {
      throw new NotFoundException("Runner not found");
    }
    return runner;
  }

  private runnerState(runner: RunnerProfile): Record<string, unknown> {
    return {
      status: runner.status,
      isVerified: runner.isVerified,
      eligibleServices: runner.eligibleServices ?? [],
      isGasEligible: runner.isGasEligible,
      gasEligibilityExpiresAt: runner.gasEligibilityExpiresAt ?? null,
      gasEligibilityApprovedBy: runner.gasEligibilityApprovedBy ?? null,
      gasEligibilityApprovedAt: runner.gasEligibilityApprovedAt ?? null,
    };
  }
}
