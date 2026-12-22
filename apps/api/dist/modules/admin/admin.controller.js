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
exports.AdminController = exports.VerifyVendorDto = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const admin_service_1 = require("./admin.service");
const runner_dto_1 = require("../runners/dto/runner.dto");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const roles_guard_1 = require("../../common/guards/roles.guard");
const roles_decorator_1 = require("../../common/decorators/roles.decorator");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
const class_validator_1 = require("class-validator");
class VerifyVendorDto {
    isVerified;
    note;
}
exports.VerifyVendorDto = VerifyVendorDto;
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", Boolean)
], VerifyVendorDto.prototype, "isVerified", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], VerifyVendorDto.prototype, "note", void 0);
let AdminController = class AdminController {
    adminService;
    constructor(adminService) {
        this.adminService = adminService;
    }
    async getDashboardStats() {
        return this.adminService.getDashboardStats();
    }
    async getAuditLogs(page, limit, resourceType) {
        return this.adminService.getAuditLogs(page ? parseInt(page, 10) : 1, limit ? parseInt(limit, 10) : 20, resourceType);
    }
    async listPendingRunners() {
        const runners = await this.adminService.listPendingRunners();
        return runners.map((runner) => this.publicRunner(runner));
    }
    async updateRunnerStatus(adminId, runnerId, dto) {
        return this.publicRunner(await this.adminService.setRunnerStatus(adminId, runnerId, dto.status, dto.reason));
    }
    async setRunnerGasEligibility(adminId, runnerId, dto) {
        return this.publicRunner(await this.adminService.setRunnerGasEligibility(adminId, runnerId, dto.isEligible, dto.reason));
    }
    async getRunnerIdentityDocument(adminId, runnerId) {
        return this.adminService.getRunnerIdentityDocumentDownload(adminId, runnerId);
    }
    async listPendingVendors() {
        return this.adminService.listPendingVendors();
    }
    async verifyVendor(adminId, vendorId, dto) {
        return this.adminService.verifyVendor(adminId, vendorId, dto.isVerified, dto.note);
    }
    publicRunner(runner) {
        const { studentIdUrl: _studentIdUrl, nationalIdUrl: _nationalIdUrl, ...publicRunner } = runner;
        return publicRunner;
    }
};
exports.AdminController = AdminController;
__decorate([
    (0, common_1.Get)("stats"),
    (0, swagger_1.ApiOperation)({ summary: "Get platform-wide dashboard analytics and GMV volume" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "Platform metrics summary" }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getDashboardStats", null);
__decorate([
    (0, common_1.Get)("audit-logs"),
    (0, swagger_1.ApiOperation)({ summary: "Get immutable audit trail entries" }),
    __param(0, (0, common_1.Query)("page")),
    __param(1, (0, common_1.Query)("limit")),
    __param(2, (0, common_1.Query)("resourceType")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getAuditLogs", null);
__decorate([
    (0, common_1.Get)("pending/runners"),
    (0, swagger_1.ApiOperation)({ summary: "List runner onboarding applications pending review" }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "listPendingRunners", null);
__decorate([
    (0, common_1.Patch)("runners/:id/status"),
    (0, swagger_1.ApiOperation)({ summary: "Approve, reject, or suspend a runner profile" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, runner_dto_1.UpdateRunnerStatusDto]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "updateRunnerStatus", null);
__decorate([
    (0, common_1.Patch)("runners/:id/gas-eligibility"),
    (0, swagger_1.ApiOperation)({ summary: "Explicitly grant or revoke Cooking Gas Refill safety eligibility" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, runner_dto_1.SetGasEligibilityDto]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "setRunnerGasEligibility", null);
__decorate([
    (0, common_1.Get)("runners/:id/identity-document"),
    (0, swagger_1.ApiOperation)({ summary: "Create a short-lived download URL for a runner identity document" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "getRunnerIdentityDocument", null);
__decorate([
    (0, common_1.Get)("pending/vendors"),
    (0, swagger_1.ApiOperation)({ summary: "List vendor store profiles pending verification" }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "listPendingVendors", null);
__decorate([
    (0, common_1.Patch)("vendors/:id/verify"),
    (0, swagger_1.ApiOperation)({ summary: "Super Admin verify or reject vendor store profile" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, VerifyVendorDto]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "verifyVendor", null);
exports.AdminController = AdminController = __decorate([
    (0, swagger_1.ApiTags)("Super Admin Operations"),
    (0, common_1.Controller)("admin"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_decorator_1.Roles)(account_role_entity_1.AccountRoleType.SUPER_ADMIN),
    (0, swagger_1.ApiBearerAuth)(),
    __metadata("design:paramtypes", [admin_service_1.AdminService])
], AdminController);
//# sourceMappingURL=admin.controller.js.map