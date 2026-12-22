import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

/** Web paths Paystack may redirect back to; the origin always comes from WEB_APP_URL. */
export const CALLBACK_PATH_PATTERN = /^\/(orders|checkout)(\/[A-Za-z0-9_-]+){0,3}\/?$/;

export class InitializePaymentDto {
  @ApiPropertyOptional({
    description: "Path on the web app to return to after Paystack checkout (default /orders/:orderId)",
    example: "/orders/018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
  })
  @IsOptional()
  @IsString()
  @Matches(CALLBACK_PATH_PATTERN, { message: "callbackPath must be an allowed web app path" })
  callbackPath?: string;

  @ApiPropertyOptional({ deprecated: true, description: "Deprecated: only its path is used, its origin is ignored" })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  callbackUrl?: string;
}

export class PaymentInitializationResponseDto {
  @ApiProperty({ description: "Paystack hosted checkout URL for the buyer" })
  authorizationUrl!: string;

  @ApiProperty({ description: "Unique payment reference for tracking and verification" })
  reference!: string;

  @ApiProperty({ description: "Paystack transaction access code" })
  accessCode!: string;

  @ApiProperty({ description: "Payable amount in integer minor currency units (Kobo)" })
  amountKobo!: number;

  @ApiProperty({ description: "Currency code", default: "NGN" })
  currency!: string;
}

export class PaymentVerificationResponseDto {
  @ApiProperty({ description: "Order ID" })
  orderId!: string;

  @ApiProperty({
    description: "Payment status of this reference",
    enum: ["PAID", "FAILED", "PENDING", "REFUND_PENDING", "REFUNDED"],
  })
  status!: "PAID" | "FAILED" | "PENDING" | "REFUND_PENDING" | "REFUNDED";

  @ApiProperty({ description: "Payment reference" })
  reference!: string;

  @ApiProperty({ description: "Amount of this attempt in minor units (Kobo)" })
  amountKobo!: number;

  @ApiProperty({ description: "Currency", default: "NGN" })
  currency!: string;

  @ApiProperty({ description: "Whether this reference was already settled previously" })
  alreadySettled!: boolean;
}
