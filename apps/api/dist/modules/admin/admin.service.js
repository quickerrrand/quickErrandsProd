"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const audit_log_entity_1 = require("./entities/audit-log.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const runner_profile_entity_1 = require("../runners/entities/runner-profile.entity");
const runner_presence_entity_1 = require("../runners/entities/runner-presence.entity");
const order_entity_1 = require("../orders/entities/order.entity");
let AdminService = class AdminService {
    auditRepo;
    campusRepo;
    vendorRepo;
    runnerRepo;
    presenceRepo;
    orderRepo;
    constructor(auditRepo, campusRepo, vendorRepo, runnerRepo, presenceRepo, orderRepo) {
        this.auditRepo = auditRepo;
        this.campusRepo = campusRepo;
        this.vendorRepo = vendorRepo;
        this.runnerRepo = runnerRepo;
        this.presenceRepo = presenceRepo;
        this.orderRepo = orderRepo;
    }
    async recordAuditLog(entry) {
        const log = this.auditRepo.create(entry);
        return this.auditRepo.save(log);
    }
    async getAuditLogs(page = 1, limit = 20, resourceType) {
        const qb = this.auditRepo.createQueryBuilder("audit").orderBy("audit.created_at", "DESC");
        if (resourceType) {
            qb.where("audit.resource_type = :resourceType", { resourceType });
        }
        qb.skip((page - 1) * limit).take(limit);
        const [data, total] = await qb.getManyAndCount();
        return { data, total };
    }
    async getDashboardStats() {
        const [campusesCount, vendorsCount, approvedRunnersCount, onlineRunnersCount, totalOrdersCount, deliveredOrdersCount] = await Promise.all([
            this.campusRepo.count({ where: { isActive: true } }),
            this.vendorRepo.count(),
            this.runnerRepo.count({ where: { status: runner_profile_entity_1.RunnerStatus.APPROVED } }),
            this.presenceRepo.count({ where: { isOnline: true } }),
            this.orderRepo.count(),
            this.orderRepo.count({ where: { status: order_entity_1.OrderStatus.DELIVERED } }),
        ]);
        const gmvResult = await this.orderRepo
            .createQueryBuilder("order")
            .select("SUM(order.total_kobo)", "totalGmv")
            .where("order.status != :cancelled", { cancelled: order_entity_1.OrderStatus.CANCELLED })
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
    async listPendingRunners() {
        return this.runnerRepo.find({
            where: { status: runner_profile_entity_1.RunnerStatus.PENDING_REVIEW },
            relations: ["account"],
            order: { createdAt: "ASC" },
        });
    }
    async listPendingVendors() {
        return this.vendorRepo.find({
            where: { isVerified: false },
            order: { createdAt: "ASC" },
        });
    }
    async verifyVendor(adminId, vendorId, isVerified, note) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorId);
        const vendor = await this.vendorRepo.findOne({ where: isUuid ? { id: vendorId } : { slug: vendorId } });
        if (!vendor) {
            throw new (await Promise.resolve().then(() => require("@nestjs/common"))).NotFoundException(`Vendor ${vendorId} not found`);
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
};
exports.AdminService = AdminService;
exports.AdminService = AdminService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(audit_log_entity_1.AuditLog)),
    __param(1, (0, typeorm_1.InjectRepository)(campus_entity_1.Campus)),
    __param(2, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(3, (0, typeorm_1.InjectRepository)(runner_profile_entity_1.RunnerProfile)),
    __param(4, (0, typeorm_1.InjectRepository)(runner_presence_entity_1.RunnerPresence)),
    __param(5, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], AdminService);
//# sourceMappingURL=admin.service.js.map