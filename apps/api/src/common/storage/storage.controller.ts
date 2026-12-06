import { Controller, Post, Get, Body, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import {
  StorageService,
  PresignedUploadResponse,
  ImageKitAuthResponse,
  ImageKitUploadResponse,
} from "./storage.service";
import { PresignedUploadDto, ImageKitUploadDto } from "./dto/upload.dto";
import { JwtAuthGuard } from "../guards/jwt-auth.guard";

@ApiTags("Storage & Uploads")
@Controller("uploads")
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get("imagekit-auth")
  @ApiOperation({ summary: "Get authentication parameters for client-side direct upload to ImageKit" })
  @ApiResponse({ status: 200, description: "ImageKit auth parameters generated successfully" })
  getImageKitAuth(): ImageKitAuthResponse {
    return this.storageService.getImageKitAuth();
  }

  @Post("imagekit-upload")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Direct server-side upload to ImageKit" })
  @ApiResponse({ status: 201, description: "File uploaded to ImageKit successfully" })
  async uploadToImageKit(@Body() dto: ImageKitUploadDto): Promise<ImageKitUploadResponse> {
    return this.storageService.uploadToImageKit({
      file: dto.file,
      fileName: dto.fileName,
      folder: dto.folder,
      tags: dto.tags,
    });
  }

  @Post("presigned-url")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get presigned PUT upload URL for S3 / Cloudflare R2" })
  @ApiResponse({ status: 201, description: "Presigned URL generated successfully" })
  async getPresignedUrl(@Body() dto: PresignedUploadDto): Promise<PresignedUploadResponse> {
    return this.storageService.getPresignedUploadUrl(dto);
  }
}
