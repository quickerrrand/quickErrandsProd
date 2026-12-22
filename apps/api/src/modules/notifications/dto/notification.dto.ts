import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from "class-validator";
import { Type } from "class-transformer";

export class SubscribePushDto {
  @ApiProperty({ description: "Browser Web Push subscription endpoint URL" })
  @IsNotEmpty()
  @IsUrl({ protocols: ["https"], require_protocol: true })
  @MaxLength(2048)
  endpoint!: string;

  @ApiProperty({ description: "Public key (p256dh) for ECDH key agreement" })
  @IsNotEmpty()
  @IsString()
  @MaxLength(256)
  p256dhKey!: string;

  @ApiProperty({ description: "Authentication secret key" })
  @IsNotEmpty()
  @IsString()
  @MaxLength(256)
  authSecret!: string;

  @ApiPropertyOptional({ description: "Client device platform", default: "web" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  platform?: string = "web";
}

export class UnsubscribePushDto {
  @ApiProperty({ description: "Endpoint URL to deactivate" })
  @IsNotEmpty()
  @IsUrl({ protocols: ["https"], require_protocol: true })
  @MaxLength(2048)
  endpoint!: string;
}

export class ListNotificationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 30;
}
