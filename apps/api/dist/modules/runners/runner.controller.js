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
exports.RunnerController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const runner_service_1 = require("./runner.service");
const runner_dto_1 = require("./dto/runner.dto");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
let RunnerController = class RunnerController {
    runnerService;
    constructor(runnerService) {
        this.runnerService = runnerService;
    }
    async onboard(accountId, dto) {
        return this.publicProfile(await this.runnerService.onboardRunner(accountId, dto));
    }
    async getProfile(accountId) {
        return this.publicProfile(await this.runnerService.getProfile(accountId));
    }
    async toggleStatus(accountId, dto) {
        return this.runnerService.setOnlineStatus(accountId, dto.isOnline);
    }
    async updateLocation(accountId, dto) {
        await this.runnerService.updateLocation(accountId, dto);
        return { success: true };
    }
    publicProfile(runner) {
        const { studentIdUrl: _studentIdUrl, nationalIdUrl: _nationalIdUrl, ...publicRunner } = runner;
        return publicRunner;
    }
};
exports.RunnerController = RunnerController;
__decorate([
    (0, common_1.Post)("onboard"),
    (0, swagger_1.ApiOperation)({ summary: "Onboard current user as a runner (requires review before online)" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "Runner profile created successfully" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, runner_dto_1.OnboardRunnerDto]),
    __metadata("design:returntype", Promise)
], RunnerController.prototype, "onboard", null);
__decorate([
    (0, common_1.Get)("me/profile"),
    (0, swagger_1.ApiOperation)({ summary: "Get current authenticated runner profile and presence status" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], RunnerController.prototype, "getProfile", null);
__decorate([
    (0, common_1.Patch)("me/status"),
    (0, swagger_1.ApiOperation)({ summary: "Toggle runner online/offline shift status" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, runner_dto_1.ToggleOnlineStatusDto]),
    __metadata("design:returntype", Promise)
], RunnerController.prototype, "toggleStatus", null);
__decorate([
    (0, common_1.Post)("me/location"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Post high-frequency runner GPS heartbeat location to PostGIS" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, runner_dto_1.UpdateRunnerLocationDto]),
    __metadata("design:returntype", Promise)
], RunnerController.prototype, "updateLocation", null);
exports.RunnerController = RunnerController = __decorate([
    (0, swagger_1.ApiTags)("Runners & Presence"),
    (0, common_1.Controller)("runners"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    __metadata("design:paramtypes", [runner_service_1.RunnerService])
], RunnerController);
//# sourceMappingURL=runner.controller.js.map