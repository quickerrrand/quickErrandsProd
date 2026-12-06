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
exports.CheckCapacityDto = exports.UpdateJobStatusDto = exports.VerifyPinDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
const fulfillment_job_entity_1 = require("../entities/fulfillment-job.entity");
class VerifyPinDto {
    pin;
}
exports.VerifyPinDto = VerifyPinDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "4821", description: "4-digit verification PIN provided by customer or vendor" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/^\d{4}$/, { message: "PIN must be exactly 4 numeric digits" }),
    __metadata("design:type", String)
], VerifyPinDto.prototype, "pin", void 0);
class UpdateJobStatusDto {
    status;
}
exports.UpdateJobStatusDto = UpdateJobStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: fulfillment_job_entity_1.JobStatus, example: fulfillment_job_entity_1.JobStatus.ARRIVED_AT_PICKUP }),
    (0, class_validator_1.IsEnum)(fulfillment_job_entity_1.JobStatus),
    __metadata("design:type", String)
], UpdateJobStatusDto.prototype, "status", void 0);
class CheckCapacityDto {
    campusId;
    latitude;
    longitude;
    serviceType;
}
exports.CheckCapacityDto = CheckCapacityDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01", description: "Campus ID" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CheckCapacityDto.prototype, "campusId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 11.152, description: "Pickup location latitude" }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CheckCapacityDto.prototype, "latitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 7.649, description: "Pickup location longitude" }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CheckCapacityDto.prototype, "longitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "FOOD_AND_DRINKS", description: "Service type" }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CheckCapacityDto.prototype, "serviceType", void 0);
//# sourceMappingURL=dispatch.dto.js.map