import {
  IsEnum,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsInt,
  IsIn,
  MaxLength,
  IsOptional,
  IsString,
  ArrayMaxSize,
  ArrayMinSize,
  Min,
  Max,
  Matches,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { VendorCategory } from "../entities/vendor.entity";

export class VendorDocumentDto {
  @ApiProperty({ enum: ["CAC", "NAFDAC", "FOOD_PERMIT"] })
  @IsIn(["CAC", "NAFDAC", "FOOD_PERMIT"])
  type!: "CAC" | "NAFDAC" | "FOOD_PERMIT";

  @ApiProperty({ example: "VENDOR_DOCUMENT/<accountId>/<uuid>.pdf", description: "Key from POST /uploads/presign (VENDOR_DOCUMENT)" })
  @IsString()
  @MaxLength(512)
  key!: string;
}

export class CreateVendorDto {
  @ApiProperty({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" })
  @IsString()
  @IsNotEmpty()
  campusId!: string;

  @ApiProperty({ example: "Mama Cass Canteen" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: VendorCategory, example: VendorCategory.FOOD_AND_DRINKS })
  @IsEnum(VendorCategory)
  category!: VendorCategory;

  @ApiPropertyOptional({ example: "Traditional meals and quick snacks on campus" })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ example: "Opposite Faculty of Arts, Samaru Campus" })
  @IsString()
  @IsNotEmpty()
  addressText!: string;

  @ApiProperty({ example: 11.15234 })
  @IsNumber()
  latitude!: number;

  @ApiProperty({ example: 7.64891 })
  @IsNumber()
  longitude!: number;

  @ApiProperty({ example: "+2348012345678" })
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @ApiPropertyOptional({ example: "https://cdn.quickerrand.app/vendors/logo.png" })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional({ example: "https://cdn.quickerrand.app/vendors/banner.png" })
  @IsString()
  @IsOptional()
  bannerUrl?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  autoAcceptOrders?: boolean;

  @ApiPropertyOptional({ type: [VendorDocumentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => VendorDocumentDto)
  documents?: VendorDocumentDto[];

  @ApiProperty({ example: "2026-12-01", description: "Vendor terms version accepted by the applicant" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  acceptedTermsVersion!: string;
}

export class UpdateVendorDto {
  @ApiPropertyOptional({ example: "Mama Cass Express" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  addressText?: string;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  longitude?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  bannerUrl?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isOpen?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  autoAcceptOrders?: boolean;

  @ApiPropertyOptional({ example: 10000, description: "Packaging fee per order in kobo (max ₦2,000)" })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(200000)
  packagingFeeKobo?: number;
}

export class ChangeBankAccountDto {
  @ApiProperty({ example: "058", description: "CBN bank code" })
  @IsString()
  @Matches(/^\d{3,6}$/)
  bankCode!: string;

  @ApiProperty({ example: "0123456789", description: "10-digit NUBAN; only the last 4 digits are stored" })
  @IsString()
  @Matches(/^\d{10}$/)
  accountNumber!: string;

  @ApiPropertyOptional({ description: "Account holder name (verified with the bank by the payout provider; not stored)" })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  accountName?: string;

  @ApiProperty({ description: "Current account password (re-authentication)" })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class VendorHoursItemDto {
  @ApiProperty({ example: 1, description: "0=Sun, 1=Mon, ..., 6=Sat" })
  @IsNumber()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @ApiProperty({ example: "08:00:00" })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, { message: "Invalid open time format (HH:MM or HH:MM:SS)" })
  openTime!: string;

  @ApiProperty({ example: "20:00:00" })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, { message: "Invalid close time format (HH:MM or HH:MM:SS)" })
  closeTime!: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isClosed?: boolean;
}

export class UpdateVendorHoursDto {
  @ApiProperty({ type: [VendorHoursItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => VendorHoursItemDto)
  hours!: VendorHoursItemDto[];
}
