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
exports.VendorController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const vendor_service_1 = require("./vendor.service");
const vendor_entity_1 = require("./entities/vendor.entity");
const vendor_dto_1 = require("./dto/vendor.dto");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const vendor_membership_guard_1 = require("../../common/guards/vendor-membership.guard");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
let VendorController = class VendorController {
    vendorService;
    constructor(vendorService) {
        this.vendorService = vendorService;
    }
    async listVendors(campusId, category, search) {
        return this.vendorService.listVendors(campusId, category, search);
    }
    async listMyVendors(ownerId) {
        return this.vendorService.listOwnedVendors(ownerId);
    }
    async getVendorById(id) {
        return this.vendorService.getVendorById(id);
    }
    async createVendor(ownerId, dto) {
        return this.vendorService.createVendor(ownerId, dto);
    }
    async updateVendor(id, dto) {
        return this.vendorService.updateVendor(id, dto);
    }
    async updateHours(id, dto) {
        return this.vendorService.setOperatingHours(id, dto.hours);
    }
};
exports.VendorController = VendorController;
__decorate([
    (0, roles_decorator_1.Public)(),
    (0, common_1.Get)("campuses/:campusId/vendors"),
    (0, swagger_1.ApiOperation)({ summary: "List active vendors on a specific campus" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "Active vendors retrieved" }),
    __param(0, (0, common_1.Param)("campusId")),
    __param(1, (0, common_1.Query)("category")),
    __param(2, (0, common_1.Query)("search")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "listVendors", null);
__decorate([
    (0, common_1.Get)("vendors/mine"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "List businesses owned by the authenticated vendor owner" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "listMyVendors", null);
__decorate([
    (0, roles_decorator_1.Public)(),
    (0, common_1.Get)("vendors/:id"),
    (0, swagger_1.ApiOperation)({ summary: "Get vendor profile with operating status and hours" }),
    __param(0, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "getVendorById", null);
__decorate([
    (0, common_1.Post)("vendors"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "Onboard and create a new vendor store" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "Vendor created successfully" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, vendor_dto_1.CreateVendorDto]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "createVendor", null);
__decorate([
    (0, common_1.Patch)("vendors/:id"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, vendor_membership_guard_1.VendorMembershipGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "Update vendor store information (owner or super_admin only)" }),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, vendor_dto_1.UpdateVendorDto]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "updateVendor", null);
__decorate([
    (0, common_1.Put)("vendors/:id/hours"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, vendor_membership_guard_1.VendorMembershipGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "Set or update vendor operating hours" }),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, vendor_dto_1.UpdateVendorHoursDto]),
    __metadata("design:returntype", Promise)
], VendorController.prototype, "updateHours", null);
exports.VendorController = VendorController = __decorate([
    (0, swagger_1.ApiTags)("Vendors & Storefronts"),
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [vendor_service_1.VendorService])
], VendorController);
//# sourceMappingURL=vendor.controller.js.map