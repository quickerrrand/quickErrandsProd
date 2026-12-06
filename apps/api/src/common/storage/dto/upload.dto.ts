import { IsArray, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class PresignedUploadDto {
  @ApiProperty({ enum: ["public", "private"], example: "public" })
  @IsEnum(["public", "private"])
  bucketType!: "public" | "private";

  @ApiProperty({ enum: ["vendors", "catalog", "runners", "chat", "avatars"], example: "vendors" })
  @IsEnum(["vendors", "catalog", "runners", "chat", "avatars"])
  folder!: "vendors" | "catalog" | "runners" | "chat" | "avatars";

  @ApiProperty({ example: "banner.png" })
  @IsString()
  @IsNotEmpty()
  filename!: string;

  @ApiProperty({ example: "image/png" })
  @IsString()
  @IsNotEmpty()
  contentType!: string;

  @ApiPropertyOptional({ example: 1048576, description: "File size in bytes" })
  @IsNumber()
  @IsOptional()
  fileSizeBytes?: number;
}

export class ImageKitUploadDto {
  @ApiProperty({ description: "Base64 encoded string or remote URL of the image/file" })
  @IsString()
  @IsNotEmpty()
  file!: string;

  @ApiProperty({ example: "store-banner.jpg" })
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @ApiPropertyOptional({ example: "/quickerrand/vendors" })
  @IsString()
  @IsOptional()
  folder?: string;

  @ApiPropertyOptional({ example: ["store", "banner"], type: [String] })
  @IsArray()
  @IsOptional()
  tags?: string[];
}
