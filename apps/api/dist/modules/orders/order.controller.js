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
exports.VendorOrderController = exports.OrderController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const order_service_1 = require("./order.service");
const order_dto_1 = require("./dto/order.dto");
const jwt_auth_guard_1 = require("../../common/guards/jwt-auth.guard");
const vendor_membership_guard_1 = require("../../common/guards/vendor-membership.guard");
const current_user_decorator_1 = require("../../common/decorators/current-user.decorator");
let OrderController = class OrderController {
    orderService;
    constructor(orderService) {
        this.orderService = orderService;
    }
    async getOrderQuote(buyerId, dto) {
        return this.orderService.calculateOrderQuote(buyerId, dto);
    }
    async createOrder(buyerId, dto) {
        return this.orderService.createOrder(buyerId, dto);
    }
    async listMyOrders(buyerId) {
        return this.orderService.listBuyerOrders(buyerId);
    }
    async getOrder(orderId, actorId, role) {
        return this.orderService.getOrderById(orderId, actorId, role);
    }
    async cancelOrder(orderId, buyerId, dto) {
        return this.orderService.cancelOrderByBuyer(buyerId, orderId, dto.cancelReason);
    }
    async confirmPriceRevision(orderId, buyerId, dto) {
        return this.orderService.confirmPriceRevision(buyerId, orderId, dto);
    }
    async simulatePayment(orderId) {
        return this.orderService.simulatePayment(orderId);
    }
};
exports.OrderController = OrderController;
__decorate([
    (0, common_1.Post)("quote"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Get server-authoritative price quote and determine Express Checkout eligibility" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "Authoritative order quote with eligibility determination", type: order_dto_1.OrderQuoteResponseDto }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, order_dto_1.OrderQuoteRequestDto]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "getOrderQuote", null);
__decorate([
    (0, common_1.Post)(),
    (0, swagger_1.ApiOperation)({ summary: "Create and submit an order (AWAITING_PAYMENT for Express, AWAITING_VENDOR_CONFIRMATION for Manual)" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "Order created successfully" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, order_dto_1.CreateOrderDto]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "createOrder", null);
__decorate([
    (0, common_1.Get)("me"),
    (0, swagger_1.ApiOperation)({ summary: "Get current buyer order history" }),
    __param(0, (0, current_user_decorator_1.CurrentUser)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "listMyOrders", null);
__decorate([
    (0, common_1.Get)(":id"),
    (0, swagger_1.ApiOperation)({ summary: "Get order details by ID" }),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(2, (0, current_user_decorator_1.CurrentUser)("activeRole")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "getOrder", null);
__decorate([
    (0, common_1.Post)(":id/cancel"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Cancel an eligible order as its buyer" }),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, order_dto_1.CancelOrderDto]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "cancelOrder", null);
__decorate([
    (0, common_1.Post)(":id/confirm-price"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Buyer approves or rejects proposed price revision" }),
    __param(0, (0, common_1.Param)("id")),
    __param(1, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, order_dto_1.ConfirmPriceRevisionDto]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "confirmPriceRevision", null);
__decorate([
    (0, common_1.Post)(":id/simulate-payment"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Simulate successful payment (Test & Dev only; 403 in Production)" }),
    __param(0, (0, common_1.Param)("id")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "simulatePayment", null);
exports.OrderController = OrderController = __decorate([
    (0, swagger_1.ApiTags)("Orders & Checkout"),
    (0, common_1.Controller)("orders"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    __metadata("design:paramtypes", [order_service_1.OrderService])
], OrderController);
let VendorOrderController = class VendorOrderController {
    orderService;
    constructor(orderService) {
        this.orderService = orderService;
    }
    async listVendorOrders(vendorId) {
        return this.orderService.listVendorOrders(vendorId);
    }
    async reviseOrderPrice(vendorId, orderId, vendorOwnerId, dto) {
        return this.orderService.reviseOrderPrice(vendorOwnerId, vendorId, orderId, dto);
    }
    async updateVendorOrderStatus(vendorId, orderId, vendorOwnerId, dto) {
        return this.orderService.updateVendorOrderStatus(vendorOwnerId, vendorId, orderId, dto.status, dto.cancelReason);
    }
};
exports.VendorOrderController = VendorOrderController;
__decorate([
    (0, common_1.Get)(),
    (0, swagger_1.ApiOperation)({ summary: "Get vendor's incoming and active orders" }),
    __param(0, (0, common_1.Param)("vendorId")),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], VendorOrderController.prototype, "listVendorOrders", null);
__decorate([
    (0, common_1.Post)(":id/revise-price"),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: "Vendor proposes price or substitution revision" }),
    __param(0, (0, common_1.Param)("vendorId")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, order_dto_1.RevisePriceDto]),
    __metadata("design:returntype", Promise)
], VendorOrderController.prototype, "reviseOrderPrice", null);
__decorate([
    (0, common_1.Patch)(":id/status"),
    (0, swagger_1.ApiOperation)({ summary: "Update a vendor-owned order's fulfillment status" }),
    __param(0, (0, common_1.Param)("vendorId")),
    __param(1, (0, common_1.Param)("id")),
    __param(2, (0, current_user_decorator_1.CurrentUser)("id")),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, order_dto_1.UpdateOrderStatusDto]),
    __metadata("design:returntype", Promise)
], VendorOrderController.prototype, "updateVendorOrderStatus", null);
exports.VendorOrderController = VendorOrderController = __decorate([
    (0, swagger_1.ApiTags)("Vendor Order Management"),
    (0, common_1.Controller)("vendors/:vendorId/orders"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, vendor_membership_guard_1.VendorMembershipGuard),
    (0, swagger_1.ApiBearerAuth)(),
    __metadata("design:paramtypes", [order_service_1.OrderService])
], VendorOrderController);
//# sourceMappingURL=order.controller.js.map