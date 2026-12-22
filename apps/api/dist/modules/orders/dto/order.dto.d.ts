import { OrderStatus } from "../entities/order.entity";
export declare class OrderItemOptionDto {
    name: string;
    priceDeltaKobo: number;
}
export declare class OrderItemRequestDto {
    catalogItemId?: string;
    name?: string;
    unitPriceKobo?: number;
    quantity: number;
    options?: OrderItemOptionDto[];
}
export declare class CreateOrderDto {
    campusId: string;
    vendorId?: string;
    serviceType: string;
    pickupAddressText: string;
    dropoffAddressText: string;
    pickupLatitude: number;
    pickupLongitude: number;
    dropoffLatitude: number;
    dropoffLongitude: number;
    scheduledWindowStart?: string;
    scheduledWindowEnd?: string;
    items: OrderItemRequestDto[];
    fulfillmentMode?: string;
    checkoutMode?: string;
    tipKobo?: number;
    quoteId?: string;
    packagingFeeKobo?: number;
}
export declare class OrderQuoteRequestDto {
    campusId: string;
    vendorId?: string;
    serviceType: string;
    fulfillmentMode?: string;
    pickupLatitude: number;
    pickupLongitude: number;
    dropoffLatitude: number;
    dropoffLongitude: number;
    items: OrderItemRequestDto[];
    tipKobo?: number;
    packagingFeeKobo?: number;
}
export declare class OrderQuoteResponseDto {
    quoteId: string;
    checkoutMode: string;
    isExpressEligible: boolean;
    eligibilityReason?: string;
    subtotalKobo: number;
    deliveryFeeKobo: number;
    serviceFeeKobo: number;
    packagingFeeKobo: number;
    tipKobo: number;
    totalKobo: number;
    currency: string;
    expiresAt: string;
}
export declare class RevisePriceDto {
    revisedSubtotalKobo?: number;
    revisedTotalKobo?: number;
    reason: string;
}
export declare class ConfirmPriceRevisionDto {
    approved: boolean;
    buyerNote?: string;
}
export declare class UpdateOrderStatusDto {
    status: OrderStatus;
    cancelReason?: string;
}
export declare class CancelOrderDto {
    cancelReason?: string;
}
