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
exports.StorageController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const storage_service_1 = require("./storage.service");
const upload_dto_1 = require("./dto/upload.dto");
const jwt_auth_guard_1 = require("../guards/jwt-auth.guard");
let StorageController = class StorageController {
    storageService;
    constructor(storageService) {
        this.storageService = storageService;
    }
    getImageKitAuth() {
        return this.storageService.getImageKitAuth();
    }
    async uploadToImageKit(dto) {
        return this.storageService.uploadToImageKit({
            file: dto.file,
            fileName: dto.fileName,
            folder: dto.folder,
            tags: dto.tags,
        });
    }
    async getPresignedUrl(dto) {
        return this.storageService.getPresignedUploadUrl(dto);
    }
};
exports.StorageController = StorageController;
__decorate([
    (0, common_1.Get)("imagekit-auth"),
    (0, swagger_1.ApiOperation)({ summary: "Get authentication parameters for client-side direct upload to ImageKit" }),
    (0, swagger_1.ApiResponse)({ status: 200, description: "ImageKit auth parameters generated successfully" }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], StorageController.prototype, "getImageKitAuth", null);
__decorate([
    (0, common_1.Post)("imagekit-upload"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "Direct server-side upload to ImageKit" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "File uploaded to ImageKit successfully" }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [upload_dto_1.ImageKitUploadDto]),
    __metadata("design:returntype", Promise)
], StorageController.prototype, "uploadToImageKit", null);
__decorate([
    (0, common_1.Post)("presigned-url"),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: "Get presigned PUT upload URL for S3 / Cloudflare R2" }),
    (0, swagger_1.ApiResponse)({ status: 201, description: "Presigned URL generated successfully" }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [upload_dto_1.PresignedUploadDto]),
    __metadata("design:returntype", Promise)
], StorageController.prototype, "getPresignedUrl", null);
exports.StorageController = StorageController = __decorate([
    (0, swagger_1.ApiTags)("Storage & Uploads"),
    (0, common_1.Controller)("uploads"),
    __metadata("design:paramtypes", [storage_service_1.StorageService])
], StorageController);
//# sourceMappingURL=storage.controller.js.map