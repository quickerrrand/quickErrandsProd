import { AdminService, DashboardStats } from "./admin.service";
import { AuditLog } from "./entities/audit-log.entity";
import { RunnerProfile } from "../runners/entities/runner-profile.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
export declare class VerifyVendorDto {
    isVerified: boolean;
    note?: string;
}
export declare class AdminController {
    private readonly adminService;
    constructor(adminService: AdminService);
    getDashboardStats(): Promise<DashboardStats>;
    getAuditLogs(page?: string, limit?: string, resourceType?: string): Promise<{
        data: AuditLog[];
        total: number;
    }>;
    listPendingRunners(): Promise<RunnerProfile[]>;
    listPendingVendors(): Promise<Vendor[]>;
    verifyVendor(adminId: string, vendorId: string, dto: VerifyVendorDto): Promise<Vendor>;
}
