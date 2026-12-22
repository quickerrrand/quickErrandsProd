import { Controller, Post, Get, Body, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { StorageService, ImageKitAuthResponse, PresignResponse } from "./storage.service";
import { PresignUploadDto } from "./dto/upload.dto";
import { JwtAuthGuard } from "../guards/jwt-auth.guard";
import { CurrentUser } from "../decorators/current-user.decorator";

@ApiTags("Storage & Uploads")
@Controller("uploads")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get("imagekit-auth")
  @ApiOperation({ summary: "Get short-lived ImageKit client-upload signature (public images only)" })
  @ApiResponse({ status: 200, description: "ImageKit auth parameters generated successfully" })
  getImageKitAuth(): ImageKitAuthResponse {
    return this.storageService.getImageKitAuth();
  }

  @Post("presign")
  @ApiOperation({ summary: "Get a presigned PUT URL; bucket, folder and key are chosen by the server from purpose" })
  @ApiResponse({ status: 201, description: "Presigned URL generated successfully" })
  presign(@CurrentUser("id") accountId: string, @Body() dto: PresignUploadDto): Promise<PresignResponse> {
    return this.storageService.presignUpload(accountId, dto);
  }
}
