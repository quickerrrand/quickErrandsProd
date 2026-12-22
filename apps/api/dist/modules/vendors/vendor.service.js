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
exports.VendorService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const vendor_entity_1 = require("./entities/vendor.entity");
const vendor_hours_entity_1 = require("./entities/vendor-hours.entity");
const campus_entity_1 = require("../campus/entities/campus.entity");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
let VendorService = class VendorService {
    vendorRepo;
    hoursRepo;
    campusRepo;
    roleRepo;
    constructor(vendorRepo, hoursRepo, campusRepo, roleRepo) {
        this.vendorRepo = vendorRepo;
        this.hoursRepo = hoursRepo;
        this.campusRepo = campusRepo;
        this.roleRepo = roleRepo;
    }
    async createVendor(ownerId, dto) {
        const campus = await this.campusRepo.findOne({
            where: { id: dto.campusId, isActive: true },
        });
        if (!campus) {
            throw new common_1.NotFoundException(`Campus ${dto.campusId} not found or inactive`);
        }
        const baseSlug = dto.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "");
        let slug = baseSlug;
        const existing = await this.vendorRepo.findOne({ where: { slug } });
        if (existing) {
            slug = `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`;
        }
        const vendor = this.vendorRepo.create({
            ownerId,
            campusId: dto.campusId,
            name: dto.name,
            slug,
            category: dto.category,
            description: dto.description,
            addressText: dto.addressText,
            phone: dto.phone,
            logoUrl: dto.logoUrl,
            bannerUrl: dto.bannerUrl,
            location: () => `ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)`,
            isOpen: true,
            autoAcceptOrders: dto.autoAcceptOrders ?? false,
            isVerified: false,
        });
        const savedVendor = await this.vendorRepo.save(vendor);
        const defaultHours = [];
        for (let day = 0; day <= 6; day++) {
            defaultHours.push({
                vendorId: savedVendor.id,
                dayOfWeek: day,
                openTime: "08:00:00",
                closeTime: "21:00:00",
                isClosed: false,
            });
        }
        await this.hoursRepo.save(defaultHours);
        const existingRole = await this.roleRepo.findOne({
            where: { accountId: ownerId, role: account_role_entity_1.AccountRoleType.VENDOR_OWNER },
        });
        if (!existingRole) {
            const newRole = this.roleRepo.create({
                accountId: ownerId,
                role: account_role_entity_1.AccountRoleType.VENDOR_OWNER,
            });
            await this.roleRepo.save(newRole);
        }
        return savedVendor;
    }
    async updateVendor(vendorId, dto) {
        const vendor = await this.vendorRepo.findOne({ where: { id: vendorId } });
        if (!vendor) {
            throw new common_1.NotFoundException(`Vendor with id ${vendorId} not found`);
        }
        if (dto.name !== undefined)
            vendor.name = dto.name;
        if (dto.description !== undefined)
            vendor.description = dto.description;
        if (dto.addressText !== undefined)
            vendor.addressText = dto.addressText;
        if (dto.phone !== undefined)
            vendor.phone = dto.phone;
        if (dto.logoUrl !== undefined)
            vendor.logoUrl = dto.logoUrl;
        if (dto.bannerUrl !== undefined)
            vendor.bannerUrl = dto.bannerUrl;
        if (dto.isOpen !== undefined)
            vendor.isOpen = dto.isOpen;
        if (dto.autoAcceptOrders !== undefined)
            vendor.autoAcceptOrders = dto.autoAcceptOrders;
        if (dto.latitude !== undefined && dto.longitude !== undefined) {
            vendor.location = () => `ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)`;
        }
        return this.vendorRepo.save(vendor);
    }
    async setOperatingHours(vendorId, hours) {
        this.validateOperatingHours(hours);
        return this.hoursRepo.manager.transaction(async (manager) => {
            const vendor = await manager.findOne(vendor_entity_1.Vendor, { where: { id: vendorId } });
            if (!vendor) {
                throw new common_1.NotFoundException(`Vendor with id ${vendorId} not found`);
            }
            await manager.delete(vendor_hours_entity_1.VendorHours, { vendorId });
            const newHours = hours.map((hour) => manager.create(vendor_hours_entity_1.VendorHours, {
                vendorId,
                dayOfWeek: hour.dayOfWeek,
                openTime: hour.openTime,
                closeTime: hour.closeTime,
                isClosed: hour.isClosed ?? false,
            }));
            return manager.save(vendor_hours_entity_1.VendorHours, newHours);
        });
    }
    async listOwnedVendors(ownerId) {
        return this.vendorRepo.find({
            where: { ownerId },
            relations: ["hours"],
            order: { createdAt: "DESC" },
        });
    }
    async getVendorById(idOrSlug) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
        let normalizedSlug = idOrSlug;
        if (idOrSlug === "mamat-kitchen" || idOrSlug === "mamat")
            normalizedSlug = "mama-iya-delicacies";
        if (idOrSlug === "samaru-provisions" || idOrSlug === "samaru")
            normalizedSlug = "samaru-fresh-mart";
        if (idOrSlug === "wellcare")
            normalizedSlug = "wellcare-campus-pharmacy";
        if (idOrSlug === "green-cross")
            normalizedSlug = "green-cross-health";
        if (idOrSlug === "unity")
            normalizedSlug = "unity-care-pharmacy";
        if (idOrSlug === "samaru-gas" ||
            idOrSlug === "abu-gas-depot-samaru" ||
            idOrSlug === "kongo-gas-depot" ||
            idOrSlug === "safe-gas" ||
            idOrSlug === "VD-404") {
            normalizedSlug = "samaru-gas";
        }
        const vendor = await this.vendorRepo.findOne({
            where: isUuid ? { id: idOrSlug } : [{ slug: idOrSlug }, { slug: normalizedSlug }],
            relations: ["hours"],
        });
        if (!vendor) {
            throw new common_1.NotFoundException(`Vendor with id or slug ${idOrSlug} not found`);
        }
        const isOpenNow = vendor.isOpen && this.isVendorOpenAt(vendor.hours || [], new Date());
        return {
            ...vendor,
            isOpenNow,
        };
    }
    async listVendors(campusId, category, search) {
        const qb = this.vendorRepo
            .createQueryBuilder("vendor")
            .leftJoinAndSelect("vendor.hours", "hours")
            .where("vendor.campus_id = :campusId", { campusId });
        if (category) {
            qb.andWhere("vendor.category = :category", { category });
        }
        if (search) {
            qb.andWhere("(vendor.name ILIKE :search OR vendor.description ILIKE :search)", {
                search: `%${search}%`,
            });
        }
        qb.orderBy("vendor.is_verified", "DESC")
            .addOrderBy("vendor.is_open", "DESC")
            .addOrderBy("vendor.name", "ASC");
        return qb.getMany();
    }
    isVendorOpenAt(hours, date) {
        const dayOfWeek = date.getDay();
        const dayHours = hours.find((h) => h.dayOfWeek === dayOfWeek);
        if (!dayHours || dayHours.isClosed) {
            return false;
        }
        const hoursStr = String(date.getHours()).padStart(2, "0");
        const minutesStr = String(date.getMinutes()).padStart(2, "0");
        const secondsStr = String(date.getSeconds()).padStart(2, "0");
        const currentTime = `${hoursStr}:${minutesStr}:${secondsStr}`;
        return currentTime >= dayHours.openTime && currentTime <= dayHours.closeTime;
    }
    validateOperatingHours(hours) {
        if (!hours.length) {
            throw new common_1.BadRequestException("Provide at least one operating-hours entry");
        }
        const seenDays = new Set();
        for (const hour of hours) {
            if (seenDays.has(hour.dayOfWeek)) {
                throw new common_1.BadRequestException("Each day may have only one operating-hours entry");
            }
            seenDays.add(hour.dayOfWeek);
            if (!hour.isClosed && this.asComparableTime(hour.openTime) >= this.asComparableTime(hour.closeTime)) {
                throw new common_1.BadRequestException("Opening time must be earlier than closing time");
            }
        }
    }
    asComparableTime(value) {
        return value.length === 5 ? `${value}:00` : value;
    }
};
exports.VendorService = VendorService;
exports.VendorService = VendorService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(1, (0, typeorm_1.InjectRepository)(vendor_hours_entity_1.VendorHours)),
    __param(2, (0, typeorm_1.InjectRepository)(campus_entity_1.Campus)),
    __param(3, (0, typeorm_1.InjectRepository)(account_role_entity_1.AccountRole)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], VendorService);
//# sourceMappingURL=vendor.service.js.map