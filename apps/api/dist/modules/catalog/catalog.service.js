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
exports.CatalogService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const catalog_item_entity_1 = require("./entities/catalog-item.entity");
const catalog_option_group_entity_1 = require("./entities/catalog-option-group.entity");
const catalog_option_entity_1 = require("./entities/catalog-option.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
let CatalogService = class CatalogService {
    itemRepo;
    groupRepo;
    optionRepo;
    vendorRepo;
    constructor(itemRepo, groupRepo, optionRepo, vendorRepo) {
        this.itemRepo = itemRepo;
        this.groupRepo = groupRepo;
        this.optionRepo = optionRepo;
        this.vendorRepo = vendorRepo;
    }
    async resolveVendorId(vendorIdOrSlug) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorIdOrSlug);
        if (isUuid)
            return vendorIdOrSlug;
        let normalizedSlug = vendorIdOrSlug;
        if (vendorIdOrSlug === "mamat-kitchen" || vendorIdOrSlug === "mamat")
            normalizedSlug = "mama-iya-delicacies";
        if (vendorIdOrSlug === "samaru-provisions" || vendorIdOrSlug === "samaru")
            normalizedSlug = "samaru-fresh-mart";
        const vendor = await this.vendorRepo.findOne({
            where: [{ slug: vendorIdOrSlug }, { slug: normalizedSlug }],
        });
        if (!vendor) {
            throw new common_1.NotFoundException(`Vendor with slug or id ${vendorIdOrSlug} not found`);
        }
        return vendor.id;
    }
    async getCatalog(vendorIdOrSlug, includeUnavailable = false) {
        let resolvedVendorId = vendorIdOrSlug;
        try {
            resolvedVendorId = await this.resolveVendorId(vendorIdOrSlug);
        }
        catch {
            return [];
        }
        const qb = this.itemRepo
            .createQueryBuilder("item")
            .leftJoinAndSelect("item.optionGroups", "group")
            .leftJoinAndSelect("group.options", "option")
            .where("item.vendor_id = :vendorId", { vendorId: resolvedVendorId });
        if (!includeUnavailable) {
            qb.andWhere("item.is_available = TRUE");
        }
        qb.orderBy("item.created_at", "ASC")
            .addOrderBy("group.name", "ASC")
            .addOrderBy("option.price_delta_kobo", "ASC");
        return qb.getMany();
    }
    async addItem(vendorId, dto) {
        const resolvedVendorId = await this.resolveVendorId(vendorId);
        if (dto.priceKobo < 0) {
            throw new common_1.BadRequestException("Price in kobo must be greater than or equal to 0");
        }
        const item = this.itemRepo.create({
            vendorId: resolvedVendorId,
            name: dto.name,
            description: dto.description,
            priceKobo: dto.priceKobo,
            imageUrl: dto.imageUrl,
            isAvailable: dto.isAvailable ?? true,
        });
        return this.itemRepo.save(item);
    }
    async updateItem(vendorId, itemId, dto) {
        const resolvedVendorId = await this.resolveVendorId(vendorId);
        const item = await this.itemRepo.findOne({
            where: { id: itemId, vendorId: resolvedVendorId },
        });
        if (!item) {
            throw new common_1.NotFoundException(`Catalog item ${itemId} not found for vendor`);
        }
        if (dto.priceKobo !== undefined) {
            if (dto.priceKobo < 0) {
                throw new common_1.BadRequestException("Price in kobo must be greater than or equal to 0");
            }
            item.priceKobo = dto.priceKobo;
        }
        if (dto.name !== undefined)
            item.name = dto.name;
        if (dto.description !== undefined)
            item.description = dto.description;
        if (dto.imageUrl !== undefined)
            item.imageUrl = dto.imageUrl;
        if (dto.isAvailable !== undefined)
            item.isAvailable = dto.isAvailable;
        return this.itemRepo.save(item);
    }
    async deleteItem(vendorId, itemId) {
        const resolvedVendorId = await this.resolveVendorId(vendorId);
        const item = await this.itemRepo.findOne({
            where: { id: itemId, vendorId: resolvedVendorId },
        });
        if (!item) {
            throw new common_1.NotFoundException(`Catalog item ${itemId} not found for vendor`);
        }
        await this.itemRepo.remove(item);
    }
    async addOptionGroup(vendorId, itemId, dto) {
        const resolvedVendorId = await this.resolveVendorId(vendorId);
        const item = await this.itemRepo.findOne({
            where: { id: itemId, vendorId: resolvedVendorId },
        });
        if (!item) {
            throw new common_1.NotFoundException(`Catalog item ${itemId} not found for vendor`);
        }
        if (dto.minSelectable > dto.maxSelectable) {
            throw new common_1.BadRequestException("minSelectable cannot be greater than maxSelectable");
        }
        const group = this.groupRepo.create({
            catalogItemId: itemId,
            name: dto.name,
            minSelectable: dto.minSelectable,
            maxSelectable: dto.maxSelectable,
        });
        return this.groupRepo.save(group);
    }
    async addOption(vendorId, groupId, dto) {
        const resolvedVendorId = await this.resolveVendorId(vendorId);
        const group = await this.groupRepo.findOne({
            where: { id: groupId },
            relations: ["catalogItem"],
        });
        if (!group || group.catalogItem?.vendorId !== resolvedVendorId) {
            throw new common_1.NotFoundException(`Option group ${groupId} not found for vendor`);
        }
        if (dto.priceDeltaKobo < 0) {
            throw new common_1.BadRequestException("priceDeltaKobo must be greater than or equal to 0");
        }
        const option = this.optionRepo.create({
            groupId,
            name: dto.name,
            priceDeltaKobo: dto.priceDeltaKobo,
            isAvailable: dto.isAvailable ?? true,
        });
        return this.optionRepo.save(option);
    }
};
exports.CatalogService = CatalogService;
exports.CatalogService = CatalogService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(catalog_item_entity_1.CatalogItem)),
    __param(1, (0, typeorm_1.InjectRepository)(catalog_option_group_entity_1.CatalogOptionGroup)),
    __param(2, (0, typeorm_1.InjectRepository)(catalog_option_entity_1.CatalogOption)),
    __param(3, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository])
], CatalogService);
//# sourceMappingURL=catalog.service.js.map