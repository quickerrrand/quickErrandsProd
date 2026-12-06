import { OrderLineSnapshot } from "./order-line-snapshot.entity";
import { PaymentIntent } from "./payment-intent.entity";
import { Account } from "../../auth/entities/account.entity";
import { Vendor } from "../../vendors/entities/vendor.entity";
export declare enum OrderStatus {
    DRAFT = "DRAFT",
    SUBMITTED = "SUBMITTED",
    AWAITING_VENDOR_CONFIRMATION = "AWAITING_VENDOR_CONFIRMATION",
    PRICE_REVISION_REQUESTED = "PRICE_REVISION_REQUESTED",
    PAYMENT_REQUIRED = "PAYMENT_REQUIRED",
    AWAITING_PAYMENT = "AWAITING_PAYMENT",
    PAYMENT_CONFIRMED = "PAYMENT_CONFIRMED",
    CONFIRMED = "CONFIRMED",
    PREPARING = "PREPARING",
    PACKING = "PACKING",
    READY_FOR_PICKUP = "READY_FOR_PICKUP",
    RUNNER_ASSIGNED = "RUNNER_ASSIGNED",
    IN_TRANSIT = "IN_TRANSIT",
    DELIVERED = "DELIVERED",
    CANCELLED = "CANCELLED",
    REJECTED = "REJECTED",
    EXPIRED = "EXPIRED"
}
export declare enum CheckoutMode {
    EXPRESS = "EXPRESS",
    MANUAL = "MANUAL"
}
export declare class Order {
    id: string;
    orderNumber: string;
    buyerId: string;
    vendorId?: string;
    serviceType: string;
    checkoutMode: CheckoutMode;
    status: OrderStatus;
    fulfillmentMode: string;
    campusId: string;
    pickupAddressText: string;
    dropoffAddressText: string;
    pickupLocation: any;
    dropoffLocation: any;
    scheduledWindowStart?: Date;
    scheduledWindowEnd?: Date;
    subtotalKobo: number;
    deliveryFeeKobo: number;
    serviceFeeKobo: number;
    packagingFeeKobo: number;
    tipKobo: number;
    totalKobo: number;
    currency: string;
    cancelReason?: string;
    version: number;
    lineSnapshots: OrderLineSnapshot[];
    paymentIntent?: PaymentIntent;
    buyer: Account;
    vendor?: Vendor;
    createdAt: Date;
    updatedAt: Date;
    runner?: {
        id: string;
        name: string;
        vehicle?: string;
        phone?: string;
        status?: string;
        eta?: string;
        rating?: number;
    } | null;
    pickupPin?: string;
    deliveryPin?: string;
}
