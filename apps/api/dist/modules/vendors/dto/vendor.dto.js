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
exports.UpdateVendorHoursDto = exports.VendorHoursItemDto = exports.UpdateVendorDto = exports.CreateVendorDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
const vendor_entity_1 = require("../entities/vendor.entity");
class CreateVendorDto {
    campusId;
    name;
    category;
    description;
    addressText;
    latitude;
    longitude;
    phone;
    logoUrl;
    bannerUrl;
    autoAcceptOrders;
}
exports.CreateVendorDto = CreateVendorDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "campusId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Mama Cass Canteen" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: vendor_entity_1.VendorCategory, example: vendor_entity_1.VendorCategory.FOOD_AND_DRINKS }),
    (0, class_validator_1.IsEnum)(vendor_entity_1.VendorCategory),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "category", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Traditional meals and quick snacks on campus" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "description", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "Opposite Faculty of Arts, Samaru Campus" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "addressText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11.15234 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateVendorDto.prototype, "latitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7.64891 }),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateVendorDto.prototype, "longitude", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "+2348012345678" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "phone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "https://cdn.quickerrand.app/vendors/logo.png" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "logoUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "https://cdn.quickerrand.app/vendors/banner.png" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], CreateVendorDto.prototype, "bannerUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: false }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], CreateVendorDto.prototype, "autoAcceptOrders", void 0);
class UpdateVendorDto {
    name;
    description;
    addressText;
    latitude;
    longitude;
    phone;
    logoUrl;
    bannerUrl;
    isOpen;
    autoAcceptOrders;
}
exports.UpdateVendorDto = UpdateVendorDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "Mama Cass Express" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "description", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "addressText", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], UpdateVendorDto.prototype, "latitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], UpdateVendorDto.prototype, "longitude", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "phone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "logoUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateVendorDto.prototype, "bannerUrl", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], UpdateVendorDto.prototype, "isOpen", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], UpdateVendorDto.prototype, "autoAcceptOrders", void 0);
class VendorHoursItemDto {
    dayOfWeek;
    openTime;
    closeTime;
    isClosed;
}
exports.VendorHoursItemDto = VendorHoursItemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1, description: "0=Sun, 1=Mon, ..., 6=Sat" }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(6),
    __metadata("design:type", Number)
], VendorHoursItemDto.prototype, "dayOfWeek", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "08:00:00" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, { message: "Invalid open time format (HH:MM or HH:MM:SS)" }),
    __metadata("design:type", String)
], VendorHoursItemDto.prototype, "openTime", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "20:00:00" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, { message: "Invalid close time format (HH:MM or HH:MM:SS)" }),
    __metadata("design:type", String)
], VendorHoursItemDto.prototype, "closeTime", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], VendorHoursItemDto.prototype, "isClosed", void 0);
class UpdateVendorHoursDto {
    hours;
}
exports.UpdateVendorHoursDto = UpdateVendorHoursDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [VendorHoursItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(7),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => VendorHoursItemDto),
    __metadata("design:type", Array)
], UpdateVendorHoursDto.prototype, "hours", void 0);
//# sourceMappingURL=vendor.dto.js.map