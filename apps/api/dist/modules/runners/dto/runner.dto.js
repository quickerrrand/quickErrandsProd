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
exports.UpdateRunnerStatusDto = exports.SetGasEligibilityDto = exports.ToggleOnlineStatusDto = exports.UpdateRunnerLocationDto = exports.OnboardRunnerDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const runner_profile_entity_1 = require("../entities/runner-profile.entity");
class OnboardRunnerDto {
    campusId;
    vehicleType;
    studentIdUrl;
    nationalIdUrl;
}
exports.OnboardRunnerDto = OnboardRunnerDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OnboardRunnerDto.prototype, "campusId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: runner_profile_entity_1.VehicleType, example: runner_profile_entity_1.VehicleType.BICYCLE }),
    (0, class_validator_1.IsEnum)(runner_profile_entity_1.VehicleType),
    __metadata("design:type", String)
], OnboardRunnerDto.prototype, "vehicleType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "runners/student_id_123.pdf", description: "Private object key; provide exactly one identity document" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OnboardRunnerDto.prototype, "studentIdUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "runners/nin_slip_123.pdf", description: "Private object key; provide exactly one identity document" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], OnboardRunnerDto.prototype, "nationalIdUrl", void 0);
class UpdateRunnerLocationDto {
    latitude;
    longitude;
    accuracyMeters;
}
exports.UpdateRunnerLocationDto = UpdateRunnerLocationDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.15234 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], UpdateRunnerLocationDto.prototype, "latitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.64891 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], UpdateRunnerLocationDto.prototype, "longitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 4.5, description: "GPS accuracy in meters" }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], UpdateRunnerLocationDto.prototype, "accuracyMeters", void 0);
class ToggleOnlineStatusDto {
    isOnline;
}
exports.ToggleOnlineStatusDto = ToggleOnlineStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ToggleOnlineStatusDto.prototype, "isOnline", void 0);
class SetGasEligibilityDto {
    isEligible;
    reason;
}
exports.SetGasEligibilityDto = SetGasEligibilityDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true, description: "Super Admin explicit grant/revocation of Cooking Gas safety certification" }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SetGasEligibilityDto.prototype, "isEligible", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Certified safety equipment verified" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], SetGasEligibilityDto.prototype, "reason", void 0);
class UpdateRunnerStatusDto {
    status;
    reason;
}
exports.UpdateRunnerStatusDto = UpdateRunnerStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: runner_profile_entity_1.RunnerStatus, example: runner_profile_entity_1.RunnerStatus.APPROVED }),
    (0, class_validator_1.IsEnum)(runner_profile_entity_1.RunnerStatus),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateRunnerStatusDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Onboarding documents verified; required when rejecting or suspending" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateRunnerStatusDto.prototype, "reason", void 0);
//# sourceMappingURL=runner.dto.js.map