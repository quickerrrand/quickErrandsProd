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
exports.Order = exports.CheckoutMode = exports.OrderStatus = void 0;
const typeorm_1 = require("typeorm");
const order_line_snapshot_entity_1 = require("./order-line-snapshot.entity");
const payment_intent_entity_1 = require("./payment-intent.entity");
const account_entity_1 = require("../../auth/entities/account.entity");
const vendor_entity_1 = require("../../vendors/entities/vendor.entity");
var OrderStatus;
(function (OrderStatus) {
    OrderStatus["DRAFT"] = "DRAFT";
    OrderStatus["SUBMITTED"] = "SUBMITTED";
    OrderStatus["AWAITING_VENDOR_CONFIRMATION"] = "AWAITING_VENDOR_CONFIRMATION";
    OrderStatus["PRICE_REVISION_REQUESTED"] = "PRICE_REVISION_REQUESTED";
    OrderStatus["PAYMENT_REQUIRED"] = "PAYMENT_REQUIRED";
    OrderStatus["AWAITING_PAYMENT"] = "AWAITING_PAYMENT";
    OrderStatus["PAYMENT_CONFIRMED"] = "PAYMENT_CONFIRMED";
    OrderStatus["CONFIRMED"] = "CONFIRMED";
    OrderStatus["PREPARING"] = "PREPARING";
    OrderStatus["PACKING"] = "PACKING";
    OrderStatus["READY_FOR_PICKUP"] = "READY_FOR_PICKUP";
    OrderStatus["RUNNER_ASSIGNED"] = "RUNNER_ASSIGNED";
    OrderStatus["IN_TRANSIT"] = "IN_TRANSIT";
    OrderStatus["DELIVERED"] = "DELIVERED";
    OrderStatus["CANCELLED"] = "CANCELLED";
    OrderStatus["REJECTED"] = "REJECTED";
    OrderStatus["EXPIRED"] = "EXPIRED";
})(OrderStatus || (exports.OrderStatus = OrderStatus = {}));
var CheckoutMode;
(function (CheckoutMode) {
    CheckoutMode["EXPRESS"] = "EXPRESS";
    CheckoutMode["MANUAL"] = "MANUAL";
})(CheckoutMode || (exports.CheckoutMode = CheckoutMode = {}));
let Order = class Order {
    id;
    orderNumber;
    buyerId;
    vendorId;
    serviceType;
    checkoutMode;
    status;
    fulfillmentMode;
    campusId;
    pickupAddressText;
    dropoffAddressText;
    pickupLocation;
    dropoffLocation;
    scheduledWindowStart;
    scheduledWindowEnd;
    subtotalKobo;
    deliveryFeeKobo;
    serviceFeeKobo;
    packagingFeeKobo;
    tipKobo;
    totalKobo;
    currency;
    cancelReason;
    version;
    lineSnapshots;
    paymentIntent;
    buyer;
    vendor;
    createdAt;
    updatedAt;
    runner;
    pickupPin;
    deliveryPin;
};
exports.Order = Order;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)("uuid"),
    __metadata("design:type", String)
], Order.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "order_number", type: "varchar", length: 32, unique: true }),
    __metadata("design:type", String)
], Order.prototype, "orderNumber", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "buyer_id", type: "uuid" }),
    __metadata("design:type", String)
], Order.prototype, "buyerId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "vendor_id", type: "uuid", nullable: true }),
    __metadata("design:type", String)
], Order.prototype, "vendorId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "service_type", type: "varchar", length: 64 }),
    __metadata("design:type", String)
], Order.prototype, "serviceType", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "checkout_mode",
        type: "varchar",
        length: 16,
        default: CheckoutMode.MANUAL,
    }),
    __metadata("design:type", String)
], Order.prototype, "checkoutMode", void 0);
__decorate([
    (0, typeorm_1.Column)({
        type: "varchar",
        length: 32,
        default: OrderStatus.SUBMITTED,
    }),
    __metadata("design:type", String)
], Order.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "fulfillment_mode", type: "varchar", length: 32, default: "DELIVERY" }),
    __metadata("design:type", String)
], Order.prototype, "fulfillmentMode", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "campus_id", type: "uuid" }),
    __metadata("design:type", String)
], Order.prototype, "campusId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "pickup_address_text", type: "text" }),
    __metadata("design:type", String)
], Order.prototype, "pickupAddressText", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "dropoff_address_text", type: "text" }),
    __metadata("design:type", String)
], Order.prototype, "dropoffAddressText", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "pickup_location",
        type: "geometry",
        spatialFeatureType: "Point",
        srid: 4326,
    }),
    __metadata("design:type", Object)
], Order.prototype, "pickupLocation", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "dropoff_location",
        type: "geometry",
        spatialFeatureType: "Point",
        srid: 4326,
    }),
    __metadata("design:type", Object)
], Order.prototype, "dropoffLocation", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "scheduled_window_start", type: "timestamptz", nullable: true }),
    __metadata("design:type", Date)
], Order.prototype, "scheduledWindowStart", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "scheduled_window_end", type: "timestamptz", nullable: true }),
    __metadata("design:type", Date)
], Order.prototype, "scheduledWindowEnd", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "subtotal_kobo",
        type: "bigint",
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "subtotalKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "delivery_fee_kobo",
        type: "bigint",
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "deliveryFeeKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "service_fee_kobo",
        type: "bigint",
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "serviceFeeKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "packaging_fee_kobo",
        type: "bigint",
        default: 0,
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "packagingFeeKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "tip_kobo",
        type: "bigint",
        default: 0,
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "tipKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({
        name: "total_kobo",
        type: "bigint",
        transformer: {
            to: (v) => v,
            from: (v) => Number(v),
        },
    }),
    __metadata("design:type", Number)
], Order.prototype, "totalKobo", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 3, default: "NGN" }),
    __metadata("design:type", String)
], Order.prototype, "currency", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "cancel_reason", type: "text", nullable: true }),
    __metadata("design:type", String)
], Order.prototype, "cancelReason", void 0);
__decorate([
    (0, typeorm_1.VersionColumn)(),
    __metadata("design:type", Number)
], Order.prototype, "version", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => order_line_snapshot_entity_1.OrderLineSnapshot, (line) => line.order, { cascade: true }),
    __metadata("design:type", Array)
], Order.prototype, "lineSnapshots", void 0);
__decorate([
    (0, typeorm_1.OneToOne)(() => payment_intent_entity_1.PaymentIntent, (pi) => pi.order),
    __metadata("design:type", payment_intent_entity_1.PaymentIntent)
], Order.prototype, "paymentIntent", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => account_entity_1.Account),
    (0, typeorm_1.JoinColumn)({ name: "buyer_id" }),
    __metadata("design:type", account_entity_1.Account)
], Order.prototype, "buyer", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => vendor_entity_1.Vendor, { nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: "vendor_id" }),
    __metadata("design:type", vendor_entity_1.Vendor)
], Order.prototype, "vendor", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: "created_at" }),
    __metadata("design:type", Date)
], Order.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: "updated_at" }),
    __metadata("design:type", Date)
], Order.prototype, "updatedAt", void 0);
exports.Order = Order = __decorate([
    (0, typeorm_1.Entity)("orders")
], Order);
//# sourceMappingURL=order.entity.js.map