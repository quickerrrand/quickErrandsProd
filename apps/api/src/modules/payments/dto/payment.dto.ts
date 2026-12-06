import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsNotEmpty, IsOptional, IsString, IsUrl } from "class-validator";

export class InitializePaymentDto {
  @ApiPropertyOptional({
    description: "Callback URL where the buyer should be redirected after completing payment on Paystack",
    example: "http://localhost:3000/orders/018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01?payment=completed",
  })
  @IsOptional()
  @IsUrl({ require_tld: false }, { message: "callbackUrl must be a valid URL" })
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

  @ApiProperty({ description: "Payment status", enum: ["PAID", "FAILED", "PENDING"] })
  status!: string;

  @ApiProperty({ description: "Payment reference" })
  reference!: string;

  @ApiProperty({ description: "Amount paid in minor units (Kobo)" })
  amountKobo!: number;

  @ApiProperty({ description: "Currency", default: "NGN" })
  currency!: string;

  @ApiProperty({ description: "Whether the order was already settled previously" })
  alreadySettled!: boolean;
}
