import { IsIn, IsInt, IsNotEmpty, IsString, MaxLength, Min } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { UPLOAD_PURPOSES, UploadPurpose } from "../storage.service";

export class PresignUploadDto {
  @ApiProperty({ enum: UPLOAD_PURPOSES, example: "AVATAR" })
  @IsIn(UPLOAD_PURPOSES)
  purpose!: UploadPurpose;

  @ApiProperty({ example: "image/png" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contentType!: string;

  @ApiProperty({ example: 1048576, description: "Exact file size in bytes (signed into the upload URL)" })
  @IsInt()
  @Min(1)
  fileSizeBytes!: number;
}
