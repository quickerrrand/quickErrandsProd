import {
  IsBoolean,
  MaxLength,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateCatalogItemDto {
  @ApiProperty({ example: "Special Fried Rice & Chicken" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: "Seasoned basmati rice with fried peppered chicken" })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ example: 250000, description: "Price in integer minor currency units (Kobo). E.g. 2,500 NGN = 250000 Kobo" })
  @IsInt()
  @Min(0, { message: "Price in kobo must be greater than or equal to 0" })
  priceKobo!: number;

  @ApiPropertyOptional({ example: "https://cdn.quickerrand.app/catalog/fried-rice.png" })
  @IsString()
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;
}

export class UpdateCatalogItemDto {
  @ApiPropertyOptional({ example: "Special Fried Rice & Peppered Chicken" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 280000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  priceKobo?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  imageUrl?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;
}

/** Accepts the contract names (minSelections/maxSelections/isRequired) and, for compatibility, minSelectable/maxSelectable. */
export class CreateCatalogOptionGroupDto {
  @ApiProperty({ example: "Choose Protein" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name!: string;

  @ApiPropertyOptional({ example: 1, description: "Minimum number of choices required" })
  @IsInt()
  @Min(0)
  @IsOptional()
  minSelections?: number;

  @ApiPropertyOptional({ example: 1, description: "Maximum choices allowed" })
  @IsInt()
  @Min(1)
  @IsOptional()
  maxSelections?: number;

  @ApiPropertyOptional({ description: "Deprecated alias of minSelections" })
  @IsInt()
  @Min(0)
  @IsOptional()
  minSelectable?: number;

  @ApiPropertyOptional({ description: "Deprecated alias of maxSelections" })
  @IsInt()
  @Min(1)
  @IsOptional()
  maxSelectable?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isRequired?: boolean;

  @ApiPropertyOptional({ example: 0 })
  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;
}

/** PATCH option group. Field names follow the go-live contract; isRequired is equivalent to minSelections >= 1. */
export class UpdateCatalogOptionGroupDto {
  @ApiPropertyOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isRequired?: boolean;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  minSelections?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(1)
  @IsOptional()
  maxSelections?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;
}

export class UpdateCatalogOptionDto {
  @ApiPropertyOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: "Additional price in integer kobo" })
  @IsInt()
  @Min(0)
  @IsOptional()
  priceDeltaKobo?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;
}

export class CreateCatalogOptionDto {
  @ApiProperty({ example: "Extra Beef" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 50000, description: "Additional price in integer kobo (500 NGN = 50000 Kobo)" })
  @IsInt()
  @Min(0)
  priceDeltaKobo!: number;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;
}
