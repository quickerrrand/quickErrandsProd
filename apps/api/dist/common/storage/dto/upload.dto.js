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
exports.ImageKitUploadDto = exports.PresignedUploadDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
class PresignedUploadDto {
    bucketType;
    folder;
    filename;
    contentType;
    fileSizeBytes;
}
exports.PresignedUploadDto = PresignedUploadDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ["public", "private"], example: "public" }),
    (0, class_validator_1.IsEnum)(["public", "private"]),
    __metadata("design:type", String)
], PresignedUploadDto.prototype, "bucketType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ["vendors", "catalog", "runners", "chat", "avatars"], example: "vendors" }),
    (0, class_validator_1.IsEnum)(["vendors", "catalog", "runners", "chat", "avatars"]),
    __metadata("design:type", String)
], PresignedUploadDto.prototype, "folder", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "banner.png" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], PresignedUploadDto.prototype, "filename", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "image/png" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], PresignedUploadDto.prototype, "contentType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 1048576, description: "File size in bytes" }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], PresignedUploadDto.prototype, "fileSizeBytes", void 0);
class ImageKitUploadDto {
    file;
    fileName;
    folder;
    tags;
}
exports.ImageKitUploadDto = ImageKitUploadDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: "Base64 encoded string or remote URL of the image/file" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ImageKitUploadDto.prototype, "file", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: "store-banner.jpg" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ImageKitUploadDto.prototype, "fileName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: "/quickerrand/vendors" }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], ImageKitUploadDto.prototype, "folder", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: ["store", "banner"], type: [String] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ImageKitUploadDto.prototype, "tags", void 0);
//# sourceMappingURL=upload.dto.js.map