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
exports.FulfillmentJob = exports.JobStatus = void 0;
const typeorm_1 = require("typeorm");
const order_entity_1 = require("../../orders/entities/order.entity");
const dispatch_offer_entity_1 = require("./dispatch-offer.entity");
const runner_assignment_entity_1 = require("./runner-assignment.entity");
var JobStatus;
(function (JobStatus) {
    JobStatus["DISPATCH_PENDING"] = "DISPATCH_PENDING";
    JobStatus["SEARCHING_RUNNER"] = "SEARCHING_RUNNER";
    JobStatus["RUNNER_ASSIGNED"] = "RUNNER_ASSIGNED";
    JobStatus["ARRIVED_AT_PICKUP"] = "ARRIVED_AT_PICKUP";
    JobStatus["PICKED_UP"] = "PICKED_UP";
    JobStatus["ARRIVED_AT_DROPOFF"] = "ARRIVED_AT_DROPOFF";
    JobStatus["DELIVERED"] = "DELIVERED";
    JobStatus["FAILED"] = "FAILED";
})(JobStatus || (exports.JobStatus = JobStatus = {}));
let FulfillmentJob = class FulfillmentJob {
    id;
    orderId;
    status;
    requiresGasCapability;
    pickupPinHash;
    deliveryPinHash;
    pickupPin;
    deliveryPin;
    version;
    order;
    offers;
    assignments;
    createdAt;
    updatedAt;
};
exports.FulfillmentJob = FulfillmentJob;
__decorate([
    (0, typeorm_1.PrimaryGeneratedColumn)("uuid"),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "id", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "order_id", type: "uuid", unique: true }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "orderId", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: "varchar", length: 32, default: JobStatus.DISPATCH_PENDING }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "status", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "requires_gas_capability", type: "boolean", default: false }),
    __metadata("design:type", Boolean)
], FulfillmentJob.prototype, "requiresGasCapability", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "pickup_pin_hash", type: "varchar", length: 255, nullable: true }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "pickupPinHash", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "delivery_pin_hash", type: "varchar", length: 255, nullable: true }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "deliveryPinHash", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "pickup_pin", type: "varchar", length: 8, nullable: true }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "pickupPin", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: "delivery_pin", type: "varchar", length: 8, nullable: true }),
    __metadata("design:type", String)
], FulfillmentJob.prototype, "deliveryPin", void 0);
__decorate([
    (0, typeorm_1.VersionColumn)(),
    __metadata("design:type", Number)
], FulfillmentJob.prototype, "version", void 0);
__decorate([
    (0, typeorm_1.OneToOne)(() => order_entity_1.Order, { onDelete: "CASCADE" }),
    (0, typeorm_1.JoinColumn)({ name: "order_id" }),
    __metadata("design:type", order_entity_1.Order)
], FulfillmentJob.prototype, "order", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => dispatch_offer_entity_1.DispatchOffer, (offer) => offer.job),
    __metadata("design:type", Array)
], FulfillmentJob.prototype, "offers", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => runner_assignment_entity_1.RunnerAssignment, (assignment) => assignment.job),
    __metadata("design:type", Array)
], FulfillmentJob.prototype, "assignments", void 0);
__decorate([
    (0, typeorm_1.CreateDateColumn)({ name: "created_at" }),
    __metadata("design:type", Date)
], FulfillmentJob.prototype, "createdAt", void 0);
__decorate([
    (0, typeorm_1.UpdateDateColumn)({ name: "updated_at" }),
    __metadata("design:type", Date)
], FulfillmentJob.prototype, "updatedAt", void 0);
exports.FulfillmentJob = FulfillmentJob = __decorate([
    (0, typeorm_1.Entity)("fulfillment_jobs")
], FulfillmentJob);
//# sourceMappingURL=fulfillment-job.entity.js.map