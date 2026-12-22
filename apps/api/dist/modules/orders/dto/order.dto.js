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
Object.defineProperty(exports, "__esModule", { value: true });
exports.CancelOrderDto = exports.UpdateOrderStatusDto = exports.ConfirmPriceRevisionDto = exports.RevisePriceDto = exports.OrderQuoteResponseDto = exports.OrderQuoteRequestDto = exports.CreateOrderDto = exports.OrderItemRequestDto = exports.OrderItemOptionDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
const order_entity_1 = require("../entities/order.entity");
class OrderItemOptionDto {
    name;
    priceDeltaKobo;
}
exports.OrderItemOptionDto = OrderItemOptionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Extra Beef" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OrderItemOptionDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], OrderItemOptionDto.prototype, "priceDeltaKobo", void 0);
class OrderItemRequestDto {
    catalogItemId;
    name;
    unitPriceKobo;
    quantity;
    options;
}
exports.OrderItemRequestDto = OrderItemRequestDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d21" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OrderItemRequestDto.prototype, "catalogItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Jollof Rice Special" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OrderItemRequestDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 250000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], OrderItemRequestDto.prototype, "unitPriceKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderItemRequestDto.prototype, "quantity", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [OrderItemOptionDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderItemOptionDto),
    __metadata("design:type", Array)
], OrderItemRequestDto.prototype, "options", void 0);
class CreateOrderDto {
    campusId;
    vendorId;
    serviceType;
    pickupAddressText;
    dropoffAddressText;
    pickupLatitude;
    pickupLongitude;
    dropoffLatitude;
    dropoffLongitude;
    scheduledWindowStart;
    scheduledWindowEnd;
    items;
    fulfillmentMode;
    checkoutMode;
    tipKobo;
    quoteId;
    packagingFeeKobo;
}
exports.CreateOrderDto = CreateOrderDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "campusId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "vendorId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "FOOD_AND_DRINKS" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "serviceType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Mama Cass Kitchen, Samaru" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "pickupAddressText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Room 14, Suleiman Hall, Samaru" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "dropoffAddressText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.1523 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "pickupLatitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.6489 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "pickupLongitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.1556 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "dropoffLatitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.6478 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "dropoffLongitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "2026-11-01T12:00:00Z" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "scheduledWindowStart", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "2026-11-01T13:00:00Z" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "scheduledWindowEnd", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [OrderItemRequestDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderItemRequestDto),
    __metadata("design:type", Array)
], CreateOrderDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "DELIVERY", default: "DELIVERY" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "fulfillmentMode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ["EXPRESS", "MANUAL"], example: "EXPRESS" }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "checkoutMode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 20000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "tipKobo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "quote_1730480000_abc" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateOrderDto.prototype, "quoteId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 10000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], CreateOrderDto.prototype, "packagingFeeKobo", void 0);
class OrderQuoteRequestDto {
    campusId;
    vendorId;
    serviceType;
    fulfillmentMode;
    pickupLatitude;
    pickupLongitude;
    dropoffLatitude;
    dropoffLongitude;
    items;
    tipKobo;
    packagingFeeKobo;
}
exports.OrderQuoteRequestDto = OrderQuoteRequestDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OrderQuoteRequestDto.prototype, "campusId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OrderQuoteRequestDto.prototype, "vendorId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "FOOD_AND_DRINKS" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OrderQuoteRequestDto.prototype, "serviceType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "DELIVERY", default: "DELIVERY" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OrderQuoteRequestDto.prototype, "fulfillmentMode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.1523 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "pickupLatitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.6489 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "pickupLongitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.1556 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "dropoffLatitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.6478 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "dropoffLongitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [OrderItemRequestDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderItemRequestDto),
    __metadata("design:type", Array)
], OrderQuoteRequestDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 20000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "tipKobo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 10000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], OrderQuoteRequestDto.prototype, "packagingFeeKobo", void 0);
class OrderQuoteResponseDto {
    quoteId;
    checkoutMode;
    isExpressEligible;
    eligibilityReason;
    subtotalKobo;
    deliveryFeeKobo;
    serviceFeeKobo;
    packagingFeeKobo;
    tipKobo;
    totalKobo;
    currency;
    expiresAt;
}
exports.OrderQuoteResponseDto = OrderQuoteResponseDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "quote_1730480000_abc" }),
    __metadata("design:type", String)
], OrderQuoteResponseDto.prototype, "quoteId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "EXPRESS" }),
    __metadata("design:type", String)
], OrderQuoteResponseDto.prototype, "checkoutMode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OrderQuoteResponseDto.prototype, "isExpressEligible", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Kitchen is open and has automatic acceptance enabled" }),
    __metadata("design:type", String)
], OrderQuoteResponseDto.prototype, "eligibilityReason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 250000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "subtotalKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 45000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "deliveryFeeKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 20000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "serviceFeeKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "packagingFeeKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 20000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "tipKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 345000 }),
    __metadata("design:type", Number)
], OrderQuoteResponseDto.prototype, "totalKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "NGN" }),
    __metadata("design:type", String)
], OrderQuoteResponseDto.prototype, "currency", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "2026-11-02T01:30:00Z" }),
    __metadata("design:type", String)
], OrderQuoteResponseDto.prototype, "expiresAt", void 0);
class RevisePriceDto {
    revisedSubtotalKobo;
    revisedTotalKobo;
    reason;
}
exports.RevisePriceDto = RevisePriceDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 280000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], RevisePriceDto.prototype, "revisedSubtotalKobo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 375000 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], RevisePriceDto.prototype, "revisedTotalKobo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Item out of season; larger portion substitution added" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RevisePriceDto.prototype, "reason", void 0);
class ConfirmPriceRevisionDto {
    approved;
    buyerNote;
}
exports.ConfirmPriceRevisionDto = ConfirmPriceRevisionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ConfirmPriceRevisionDto.prototype, "approved", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Accepted price increase" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], ConfirmPriceRevisionDto.prototype, "buyerNote", void 0);
class UpdateOrderStatusDto {
    status;
    cancelReason;
}
exports.UpdateOrderStatusDto = UpdateOrderStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: order_entity_1.OrderStatus, example: order_entity_1.OrderStatus.PREPARING }),
    (0, class_validator_1.IsEnum)(order_entity_1.OrderStatus),
    __metadata("design:type", String)
], UpdateOrderStatusDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Out of key ingredient" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateOrderStatusDto.prototype, "cancelReason", void 0);
class CancelOrderDto {
    cancelReason;
}
exports.CancelOrderDto = CancelOrderDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "I no longer need this order" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CancelOrderDto.prototype, "cancelReason", void 0);
//# sourceMappingURL=order.dto.js.map