import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { OrderStatus } from "../entities/order.entity";

export const ORDER_SERVICE_TYPES = [
  "FOOD_AND_DRINKS",
  "GROCERIES_AND_SHOPS",
  "SEND_PACKAGE",
  "CUSTOM_ERRAND",
  "COOKING_GAS",
  "PHARMACY",
] as const;

export class QuoteItemDto {
  @ApiPropertyOptional({ description: "Vendor orders: catalog item of that vendor (required)" })
  @IsOptional()
  @IsUUID()
  catalogItemId?: string;

  @ApiPropertyOptional({ description: "Vendor orders: the buyer's approved inquiry quote, priced from the server record" })
  @IsOptional()
  @IsUUID()
  inquiryId?: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;

  @ApiPropertyOptional({ type: [String], description: "Catalog option ids" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID("all", { each: true })
  optionIds?: string[];

  @ApiPropertyOptional({ description: "Task orders only: item/package description" })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @ApiPropertyOptional({ description: "Custom errand only: buyer-declared ESTIMATED unit cost in kobo (capped by policy)" })
  @IsOptional()
  @IsInt()
  @Min(0)
  estimatedItemCostKobo?: number;
}

export class GeoPointDto {
  @ApiProperty({ example: 11.1556 })
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 7.6478 })
  @IsLongitude()
  lng!: number;

  @ApiProperty({ example: "Room 14, Suleiman Hall" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  landmark!: string;
}

export class ScheduledWindowDto {
  @ApiProperty({ example: "2026-11-01T12:00:00+01:00", description: "ISO 8601 with offset" })
  @IsISO8601({ strict: true })
  start!: string;

  @ApiProperty({ example: "2026-11-01T13:00:00+01:00" })
  @IsISO8601({ strict: true })
  end!: string;

  @ApiPropertyOptional({ example: "Africa/Lagos", description: "Only the campus timezone is supported" })
  @IsOptional()
  @IsIn(["Africa/Lagos"])
  timezone?: "Africa/Lagos";
}

export class RecipientDto {
  @ApiProperty({ example: "Aisha Bello" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: "08031234567", description: "Nigerian mobile; normalised to E.164" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;
}

export class OrderQuoteRequestDto {
  @ApiPropertyOptional({ description: "Required for vendor orders" })
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional({ description: "Required for task orders (no vendor)" })
  @IsOptional()
  @IsUUID()
  campusId?: string;

  @ApiProperty({ enum: ORDER_SERVICE_TYPES, description: "Ignored for vendor orders (derived from vendor category)" })
  @IsIn(ORDER_SERVICE_TYPES as unknown as string[])
  serviceType!: string;

  @ApiPropertyOptional({ enum: ["DELIVERY", "PICKUP"], default: "DELIVERY" })
  @IsOptional()
  @IsIn(["DELIVERY", "PICKUP"])
  fulfillmentMode?: "DELIVERY" | "PICKUP";

  @ApiProperty({ type: [QuoteItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items!: QuoteItemDto[];

  @ApiPropertyOptional({ description: "Saved location id or campus landmark id" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  dropoffLocationId?: string;

  @ApiPropertyOptional({ type: GeoPointDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  dropoff?: GeoPointDto;

  @ApiPropertyOptional({ type: GeoPointDto, description: "Task orders only: where the runner collects" })
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  pickup?: GeoPointDto;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  tipKobo?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  urgent?: boolean;

  @ApiPropertyOptional({ type: ScheduledWindowDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ScheduledWindowDto)
  scheduledWindow?: ScheduledWindowDto;

  @ApiPropertyOptional({ example: "Call on arrival at the gate", description: "Task orders: handover notes for the runner" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({ type: RecipientDto, description: "Send Package / Custom Errand: who receives at dropoff" })
  @IsOptional()
  @ValidateNested()
  @Type(() => RecipientDto)
  recipient?: RecipientDto;
}

export class QuoteLineDto {
  catalogItemId?: string;
  inquiryId?: string;
  name!: string;
  quantity!: number;
  unitPriceKobo!: number;
  options!: Array<{ id: string; name: string; priceDeltaKobo: number }>;
  totalPriceKobo!: number;
  isEstimate!: boolean;
}

export class OrderQuoteResponseDto {
  @ApiProperty() quoteId!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty({ enum: ["EXPRESS", "MANUAL"] }) checkoutMode!: string;
  @ApiProperty() isExpressEligible!: boolean;
  @ApiPropertyOptional() eligibilityReason?: string;
  @ApiProperty() serviceType!: string;
  @ApiProperty({ type: [QuoteLineDto] }) lines!: QuoteLineDto[];
  @ApiProperty() subtotalKobo!: number;
  @ApiProperty() packagingFeeKobo!: number;
  @ApiProperty() deliveryFeeKobo!: number;
  @ApiProperty() serviceFeeKobo!: number;
  @ApiProperty() urgencyFeeKobo!: number;
  @ApiProperty() vatKobo!: number;
  @ApiProperty() tipKobo!: number;
  @ApiProperty() totalKobo!: number;
  @ApiProperty({ example: "NGN" }) currency!: string;
  @ApiPropertyOptional({ description: "Custom errands: subtotal is the buyer's estimate, not a vendor price" })
  subtotalIsEstimate?: boolean;
}

export class CreateOrderDto {
  @ApiProperty({ description: "Quote returned by POST /orders/quote" })
  @IsUUID()
  quoteId!: string;

  @ApiPropertyOptional({ example: "No pepper please" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  buyerNote?: string;

  @ApiPropertyOptional({ example: "Leave at the porter's lodge", description: "Delivery instructions for the runner" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  deliveryInstructions?: string;
}

export class RevisionLineDto {
  @ApiProperty({ description: "order_line_snapshots id" })
  @IsUUID()
  lineId!: string;

  @ApiProperty({ example: 260000 })
  @IsInt()
  @Min(0)
  unitPriceKobo!: number;

  @ApiProperty({ example: 1, description: "0 removes the line (out of stock)" })
  @IsInt()
  @Min(0)
  @Max(50)
  quantity!: number;
}

export class RevisePriceDto {
  @ApiProperty({ type: [RevisionLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RevisionLineDto)
  lines!: RevisionLineDto[];

  @ApiProperty({ example: "Chicken is out; substituted with beef at a higher price" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ConfirmPriceRevisionDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  approved!: boolean;

  @ApiPropertyOptional({ example: "Accepted price increase" })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  buyerNote?: string;
}

export const VENDOR_CANCEL_REASON_CODES = [
  "OUT_OF_STOCK",
  "KITCHEN_CLOSED",
  "CANNOT_FULFIL_IN_TIME",
  "SUSPECTED_FRAUD",
  "OTHER",
] as const;

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PREPARING })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiPropertyOptional({ enum: VENDOR_CANCEL_REASON_CODES, description: "Required to cancel/reject" })
  @IsOptional()
  @IsIn(VENDOR_CANCEL_REASON_CODES as unknown as string[])
  reasonCode?: string;

  @ApiPropertyOptional({ example: "Out of key ingredient" })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  cancelReason?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ example: "I no longer need this order" })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  cancelReason?: string;
}

export class HandoverPinDto {
  @ApiProperty({ example: "4821" })
  @IsString()
  @IsNotEmpty()
  pin!: string;
}

export const ADMIN_CANCEL_REASON_CODES = [
  "BUYER_REQUEST",
  "VENDOR_UNABLE",
  "NO_RUNNER_AVAILABLE",
  "FRAUD_SUSPECTED",
  "SAFETY",
  "OTHER",
] as const;

export class AdminCancelOrderDto {
  @ApiProperty({ enum: ADMIN_CANCEL_REASON_CODES })
  @IsIn(ADMIN_CANCEL_REASON_CODES as unknown as string[])
  reasonCode!: string;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @MaxLength(1000)
  note!: string;
}

export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class AdminOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;
}

export class PricingReasonDto {
  @IsOptional() @IsString() @MaxLength(64) reasonCode?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class CreatePricingPolicyDto {
  @IsInt() @Min(0) baseDeliveryFeeKobo!: number;
  @IsInt() @Min(0) perStepFeeKobo!: number;
  @IsInt() @Min(1) stepMeters!: number;
  @IsInt() @Min(0) freeDistanceMeters!: number;
  @IsInt() @Min(0) @Max(10000) serviceFeeBps!: number;
  @IsInt() @Min(0) serviceFeeMinKobo!: number;
  @IsInt() @Min(0) serviceFeeMaxKobo!: number;
  @IsInt() @Min(0) @Max(10000) vendorCommissionBps!: number;
  @IsInt() @Min(0) @Max(10000) platformDeliveryShareBps!: number;
  @IsInt() @Min(0) @Max(10000) vatBps!: number;
  @IsOptional() @IsBoolean() serviceFeeAppliesToPickup?: boolean;
  @IsOptional() @IsInt() @Min(0) urgencyFeeKobo?: number;
  @IsOptional() @IsInt() @Min(0) maxTipKobo?: number;
  @IsOptional() @IsInt() @Min(0) maxDeclaredItemCostKobo?: number;
  @ApiProperty({ description: "Future ISO 8601 instant" })
  @IsISO8601({ strict: true })
  effectiveAt!: string;
  // Audit reason from the admin confirm dialog (recorded on the audit row, not on the policy).
  @IsOptional() @IsString() @MaxLength(64) reasonCode?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
