import { IsString, IsNotEmpty, IsOptional, IsNumber, Min } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class RecordInquiryMessageDto {
  @ApiProperty({ description: "Unique conversation identifier" })
  @IsString()
  @IsNotEmpty()
  conversationId!: string;

  @ApiProperty({ description: "Target vendor ID, slug, or business key" })
  @IsString()
  @IsNotEmpty()
  businessId!: string;

  @ApiProperty({ description: "Vendor business display name" })
  @IsString()
  @IsNotEmpty()
  vendorName!: string;

  @ApiProperty({ description: "Buyer student name" })
  @IsString()
  @IsNotEmpty()
  buyerName!: string;

  @ApiPropertyOptional({ description: "Buyer student email" })
  @IsString()
  @IsOptional()
  buyerEmail?: string;

  @ApiProperty({ description: "Inquiry or chat message text" })
  @IsString()
  @IsNotEmpty()
  text!: string;
}

export class VendorReplyDto {
  @ApiProperty({ description: "Vendor reply message text" })
  @IsString()
  @IsNotEmpty()
  text!: string;
}

export class VendorQuoteDto {
  @ApiProperty({ description: "Quoted item or custom meal name" })
  @IsString()
  @IsNotEmpty()
  item!: string;

  @ApiProperty({ description: "Item quantity", example: 1 })
  @IsNumber()
  @Min(1)
  quantity!: number;

  @ApiProperty({ description: "Price in minor currency units (kobo)", example: 250000 })
  @IsNumber()
  @Min(1)
  priceMinor!: number;

  @ApiProperty({ description: "Quote validity duration or expiry timestamp", example: "30 minutes" })
  @IsString()
  @IsNotEmpty()
  expiresAt!: string;
}
