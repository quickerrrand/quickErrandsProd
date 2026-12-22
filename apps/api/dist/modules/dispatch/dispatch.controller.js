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
exports.DispatchController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const dispatch_service_1 = require("./dispatch.service");
const dispatch_dto_1 = require("./dto/dispatch.dto");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
const public_decorator_1 = require("../../common/decorators/public.decorator");
const runner_service_1 = require("../runners/runner.service");
let DispatchController = class DispatchController {
    dispatchService;
    runnerService;
    constructor(dispatchService, runnerService) {
        this.dispatchService = dispatchService;
        this.runnerService = runnerService;
    }
    async checkCapacity(query) {
        const lat = query.latitude ?? 11.152;
        const lng = query.longitude ?? 7.649;
        return this.dispatchService.checkCapacity(query.campusId, lat, lng, query.serviceType);
    }
    async initiateDispatch(actor, orderId) {
        return this.dispatchService.initiateDispatch(orderId, actor);
    }
    async claimOffer(accountId, offerId) {
        const runner = await this.runnerService.getProfile(accountId);
        return this.dispatchService.claimOffer(runner.id, offerId);
    }
    async verifyPickup(accountId, jobId, dto) {
        const runner = await this.runnerService.getProfile(accountId);
        return this.dispatchService.verifyPickupPin(runner.id, jobId, dto.pin);
    }
    async verifyDelivery(accountId, jobId, dto) {
        const runner = await this.runnerService.getProfile(accountId);
        return this.dispatchService.verifyDeliveryPin(runner.id, jobId, dto.pin);
    }
    async getMyOffers(accountId) {
        const runner = await this.runnerService.getProfile(accountId);
        return this.dispatchService.listOffersForRunner(runner.id);
    }
    async getMyActiveAssignment(accountId) {
        const runner = await this.runnerService.getProfile(accountId);
        return this.dispatchService.getActiveAssignmentForRunner(runner.id);
    }
    async getJob(actor, orderId) {
        return this.dispatchService.getJobForActor(orderId, actor);
    }
};
exports.DispatchController = DispatchController;
__decorate([
    (0, common_1.Get)("capacity"),
    (0, public_decorator_1.Public)(),
    (0, swagger_1.ApiOperation)({ summary: "Check live runner availability and delivery capacity" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "Runner capacity details" }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [dispatch_dto_1.CheckCapacityDto]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "checkCapacity", null);
__decorate([
    (0, common_1.Post)("orders/:orderId/initiate"),
    (0, swagger_1.ApiOperation)({ summary: "Initiate dispatch matching for a confirmed order" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "Dispatch initiated and offers broadcasted" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)("orderId")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "initiateDispatch", null);
__decorate([
    (0, common_1.Post)("offers/:offerId/claim"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Atomic single-winner offer claim by runner" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "Offer successfully claimed" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("offerId")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "claimOffer", null);
__decorate([
    (0, common_1.Post)("jobs/:jobId/verify-pickup"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Verify 4-digit pickup PIN and advance order to IN_TRANSIT" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("jobId")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, dispatch_dto_1.VerifyPinDto]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "verifyPickup", null);
__decorate([
    (0, common_1.Post)("jobs/:jobId/verify-delivery"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Verify 4-digit customer delivery PIN and complete order" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Param)("jobId")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, dispatch_dto_1.VerifyPinDto]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "verifyDelivery", null);
__decorate([
    (0, common_1.Get)("offers/me"),
    (0, swagger_1.ApiOperation)({ summary: "Get current pending dispatch offers for the logged in runner" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "getMyOffers", null);
__decorate([
    (0, common_1.Get)("assignments/me"),
    (0, swagger_1.ApiOperation)({ summary: "Get currently active claimed delivery assignment for the logged in runner" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "getMyActiveAssignment", null);
__decorate([
    (0, common_1.Get)("orders/:orderId/job"),
    (0, swagger_1.ApiOperation)({ summary: "Get fulfillment job and assigned runner details" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Param)("orderId")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], DispatchController.prototype, "getJob", null);
exports.DispatchController = DispatchController = __decorate([
    (0, swagger_1.ApiTags)("Dispatch & Fulfillment"),
    (0, common_1.Controller)("dispatch"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    __metadata("design:paramtypes", [dispatch_service_1.DispatchService,
        runner_service_1.RunnerService])
], DispatchController);
//# sourceMappingURL=dispatch.controller.js.map