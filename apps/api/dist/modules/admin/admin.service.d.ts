import { Repository } from "typeorm";
import { AuditLog } from "./entities/audit-log.entity";
import { Campus } from "../campus/entities/campus.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { RunnerPresence } from "../runners/entities/runner-presence.entity";
import { Order } from "../orders/entities/order.entity";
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
export declare class AdminService {
    private readonly auditRepo;
    private readonly campusRepo;
    private readonly vendorRepo;
    private readonly runnerRepo;
    private readonly presenceRepo;
    private readonly orderRepo;
    private readonly storageService;
    constructor(auditRepo: Repository<AuditLog>, campusRepo: Repository<Campus>, vendorRepo: Repository<Vendor>, runnerRepo: Repository<RunnerProfile>, presenceRepo: Repository<RunnerPresence>, orderRepo: Repository<Order>, storageService: StorageService);
    recordAuditLog(entry: {
        actorId?: string;
        actorRole: string;
        action: string;
        resourceType: string;
        resourceId: string;
        beforeState?: any;
        afterState?: any;
        ipAddress?: string;
        userAgent?: string;
    }): Promise<AuditLog>;
    getAuditLogs(page?: number, limit?: number, resourceType?: string): Promise<{
        data: AuditLog[];
        total: number;
    }>;
    getDashboardStats(): Promise<DashboardStats>;
    listPendingRunners(): Promise<RunnerProfile[]>;
    setRunnerStatus(adminId: string, runnerId: string, status: RunnerStatus, reason?: string): Promise<RunnerProfile>;
    setRunnerGasEligibility(adminId: string, runnerId: string, isEligible: boolean, reason: string): Promise<RunnerProfile>;
    getRunnerIdentityDocumentDownload(adminId: string, runnerId: string): Promise<{
        downloadUrl: string;
        expiresInSeconds: number;
    }>;
    private findRunner;
    private runnerState;
    private updateRunnerStatusInTransaction;
    private updateRunnerGasEligibilityInTransaction;
    listPendingVendors(): Promise<Vendor[]>;
    verifyVendor(adminId: string, vendorId: string, isVerified: boolean, note?: string): Promise<Vendor>;
}
