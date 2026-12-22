import { IsInt, IsISO8601, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class RecordInquiryMessageDto {
  @ApiProperty({ description: "Client conversation identifier (unique per inquiry)" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  conversationId!: string;

  @ApiProperty({ description: "Target vendor id (uuid) or exact slug" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  businessId!: string;

  @ApiProperty({ description: "Inquiry message text" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;

  // Accepted for client compatibility but ignored: names come from the server records.
  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  vendorName?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  buyerName?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  buyerEmail?: string;
}

export class VendorReplyDto {
  @ApiProperty({ description: "Vendor reply message text" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;
}

export class VendorQuoteDto {
  @ApiProperty({ description: "Quoted item or custom meal name" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  item!: string;

  @ApiProperty({ description: "Item quantity", example: 1 })
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity!: number;

  @ApiProperty({ description: "Total price in kobo (NGN minor units)", example: 250000 })
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  priceMinor!: number;

  @ApiProperty({ description: "Quote expiry as an ISO-8601 UTC timestamp (future, at most 7 days ahead)" })
  @IsISO8601({ strict: true })
  expiresAt!: string;
}
