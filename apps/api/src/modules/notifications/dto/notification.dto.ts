import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Max, Min } from "class-validator";
import { Type } from "class-transformer";

export class SubscribePushDto {
  @ApiProperty({ description: "Browser Web Push subscription endpoint URL" })
  @IsNotEmpty()
  @IsUrl({ require_tld: false })
  endpoint!: string;

  @ApiProperty({ description: "Public key (p256dh) for ECDH key agreement" })
  @IsNotEmpty()
  @IsString()
  p256dhKey!: string;

  @ApiProperty({ description: "Authentication secret key" })
  @IsNotEmpty()
  @IsString()
  authSecret!: string;

  @ApiPropertyOptional({ description: "Client device platform", default: "web" })
  @IsOptional()
  @IsString()
  platform?: string = "web";
}

export class UnsubscribePushDto {
  @ApiProperty({ description: "Endpoint URL to deactivate" })
  @IsNotEmpty()
  @IsUrl({ require_tld: false })
  endpoint!: string;
}

export class SendNotificationDto {
  @ApiProperty({ description: "Recipient account ID" })
  @IsNotEmpty()
  @IsString()
  userId!: string;

  @ApiProperty({ description: "Notification title" })
  @IsNotEmpty()
  @IsString()
  title!: string;

  @ApiProperty({ description: "Notification body text" })
  @IsNotEmpty()
  @IsString()
  body!: string;

  @ApiPropertyOptional({
    description: "Target delivery channel",
    enum: ["ALL", "PUSH", "SMS", "IN_APP"],
    default: "ALL",
  })
  @IsOptional()
  @IsString()
  channel?: "ALL" | "PUSH" | "SMS" | "IN_APP" = "ALL";

  @ApiPropertyOptional({ description: "Optional metadata payload" })
  @IsOptional()
  data?: Record<string, any>;
}

export class ListNotificationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 30;
}
