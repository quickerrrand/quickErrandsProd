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
exports.VendorMembershipGuard = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const vendor_entity_1 = require("../../modules/vendors/entities/vendor.entity");
const account_role_entity_1 = require("../../modules/auth/entities/account-role.entity");
let VendorMembershipGuard = class VendorMembershipGuard {
    vendorRepo;
    constructor(vendorRepo) {
        this.vendorRepo = vendorRepo;
    }
    async canActivate(context) {
        const request = context.switchToHttp().getRequest();
        const user = request.user;
        if (!user) {
            throw new common_1.ForbiddenException("Authentication required");
        }
        const roles = user.roles || [];
        if (user.activeRole === account_role_entity_1.AccountRoleType.SUPER_ADMIN || roles.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN)) {
            return true;
        }
        const vendorId = request.params?.vendorId || request.params?.id;
        if (!vendorId || vendorId === "undefined") {
            return true;
        }
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorId);
        let normalizedSlug = vendorId;
        if (vendorId === "mamat-kitchen" || vendorId === "mamat")
            normalizedSlug = "mama-iya-delicacies";
        if (vendorId === "samaru-provisions" || vendorId === "samaru")
            normalizedSlug = "samaru-fresh-mart";
        if (vendorId === "wellcare-pharmacy" || vendorId === "wellcare")
            normalizedSlug = "wellcare-campus-pharmacy";
        if (vendorId === "green-cross")
            normalizedSlug = "green-cross-health";
        if (vendorId === "unity")
            normalizedSlug = "unity-care-pharmacy";
        const vendor = await this.vendorRepo.findOne({
            where: isUuid ? { id: vendorId } : [{ slug: vendorId }, { slug: normalizedSlug }],
        });
        if (!vendor) {
            throw new common_1.NotFoundException(`Vendor with id or slug ${vendorId} not found`);
        }
        if (vendor.ownerId !== user.id) {
            throw new common_1.ForbiddenException("You do not have administrative access to this vendor");
        }
        request.vendor = vendor;
        return true;
    }
};
exports.VendorMembershipGuard = VendorMembershipGuard;
exports.VendorMembershipGuard = VendorMembershipGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __metadata("design:paramtypes", [typeorm_2.Repository])
], VendorMembershipGuard);
//# sourceMappingURL=vendor-membership.guard.js.map