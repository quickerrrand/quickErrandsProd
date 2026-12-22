import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { OrderStatus } from "../entities/order.entity";

export class OrderItemOptionDto {
  @ApiProperty({ example: "Extra Beef" })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 50000 })
  @IsInt()
  @Min(0)
  priceDeltaKobo!: number;
}

export class OrderItemRequestDto {
  @ApiPropertyOptional({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d21" })
  @IsString()
  @IsOptional()
  catalogItemId?: string;

  @ApiPropertyOptional({ example: "Jollof Rice Special" })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 250000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  unitPriceKobo?: number;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({ type: [OrderItemOptionDto] })
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => OrderItemOptionDto)
  options?: OrderItemOptionDto[];
}

export class CreateOrderDto {
  @ApiProperty({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" })
  @IsString()
  @IsNotEmpty()
  campusId!: string;

  @ApiPropertyOptional({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11" })
  @IsString()
  @IsOptional()
  vendorId?: string;

  @ApiProperty({ example: "FOOD_AND_DRINKS" })
  @IsString()
  @IsNotEmpty()
  serviceType!: string;

  @ApiProperty({ example: "Mama Cass Kitchen, Samaru" })
  @IsString()
  @IsNotEmpty()
  pickupAddressText!: string;

  @ApiProperty({ example: "Room 14, Suleiman Hall, Samaru" })
  @IsString()
  @IsNotEmpty()
  dropoffAddressText!: string;

  @ApiProperty({ example: 11.1523 })
  @IsNumber()
  pickupLatitude!: number;

  @ApiProperty({ example: 7.6489 })
  @IsNumber()
  pickupLongitude!: number;

  @ApiProperty({ example: 11.1556 })
  @IsNumber()
  dropoffLatitude!: number;

  @ApiProperty({ example: 7.6478 })
  @IsNumber()
  dropoffLongitude!: number;

  @ApiPropertyOptional({ example: "2026-11-01T12:00:00Z" })
  @IsString()
  @IsOptional()
  scheduledWindowStart?: string;

  @ApiPropertyOptional({ example: "2026-11-01T13:00:00Z" })
  @IsString()
  @IsOptional()
  scheduledWindowEnd?: string;

  @ApiProperty({ type: [OrderItemRequestDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemRequestDto)
  items!: OrderItemRequestDto[];

  @ApiPropertyOptional({ example: "DELIVERY", default: "DELIVERY" })
  @IsString()
  @IsOptional()
  fulfillmentMode?: string;

  @ApiPropertyOptional({ enum: ["EXPRESS", "MANUAL"], example: "EXPRESS" })
  @IsOptional()
  checkoutMode?: string;

  @ApiPropertyOptional({ example: 20000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  tipKobo?: number;

  @ApiPropertyOptional({ example: "quote_1730480000_abc" })
  @IsString()
  @IsOptional()
  quoteId?: string;

  @ApiPropertyOptional({ example: 10000 })
  @IsInt()
  @IsOptional()
  packagingFeeKobo?: number;
}

export class OrderQuoteRequestDto {
  @ApiProperty({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01" })
  @IsString()
  @IsNotEmpty()
  campusId!: string;

  @ApiPropertyOptional({ example: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11" })
  @IsString()
  @IsOptional()
  vendorId?: string;

  @ApiProperty({ example: "FOOD_AND_DRINKS" })
  @IsString()
  @IsNotEmpty()
  serviceType!: string;

  @ApiPropertyOptional({ example: "DELIVERY", default: "DELIVERY" })
  @IsString()
  @IsOptional()
  fulfillmentMode?: string;

  @ApiProperty({ example: 11.1523 })
  @IsNumber()
  pickupLatitude!: number;

  @ApiProperty({ example: 7.6489 })
  @IsNumber()
  pickupLongitude!: number;

  @ApiProperty({ example: 11.1556 })
  @IsNumber()
  dropoffLatitude!: number;

  @ApiProperty({ example: 7.6478 })
  @IsNumber()
  dropoffLongitude!: number;

  @ApiProperty({ type: [OrderItemRequestDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemRequestDto)
  items!: OrderItemRequestDto[];

  @ApiPropertyOptional({ example: 20000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  tipKobo?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsInt()
  @IsOptional()
  packagingFeeKobo?: number;
}

export class OrderQuoteResponseDto {
  @ApiProperty({ example: "quote_1730480000_abc" })
  quoteId!: string;

  @ApiProperty({ example: "EXPRESS" })
  checkoutMode!: string;

  @ApiProperty({ example: true })
  isExpressEligible!: boolean;

  @ApiPropertyOptional({ example: "Kitchen is open and has automatic acceptance enabled" })
  eligibilityReason?: string;

  @ApiProperty({ example: 250000 })
  subtotalKobo!: number;

  @ApiProperty({ example: 45000 })
  deliveryFeeKobo!: number;

  @ApiProperty({ example: 20000 })
  serviceFeeKobo!: number;

  @ApiProperty({ example: 10000 })
  packagingFeeKobo!: number;

  @ApiProperty({ example: 20000 })
  tipKobo!: number;

  @ApiProperty({ example: 345000 })
  totalKobo!: number;

  @ApiProperty({ example: "NGN" })
  currency!: string;

  @ApiProperty({ example: "2026-11-02T01:30:00Z" })
  expiresAt!: string;
}

export class RevisePriceDto {
  @ApiPropertyOptional({ example: 280000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  revisedSubtotalKobo?: number;

  @ApiPropertyOptional({ example: 375000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  revisedTotalKobo?: number;

  @ApiProperty({ example: "Item out of season; larger portion substitution added" })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ConfirmPriceRevisionDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  approved!: boolean;

  @ApiPropertyOptional({ example: "Accepted price increase" })
  @IsString()
  @IsOptional()
  buyerNote?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PREPARING })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiPropertyOptional({ example: "Out of key ingredient" })
  @IsString()
  @IsOptional()
  cancelReason?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ example: "I no longer need this order" })
  @IsString()
  @IsOptional()
  cancelReason?: string;
}
