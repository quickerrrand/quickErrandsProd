import { apiClient } from "./api-client";

export interface QuoteLineInput {
  /** Catalog line. Exactly one of catalogItemId / inquiryId is set. */
  catalogItemId?: string;
  /** Approved vendor inquiry quote; the server prices it from its own record. */
  inquiryId?: string;
  quantity: number;
  optionIds: string[];
}

/** Task-based services (custom errand, package) describe items instead of catalog lines. */
export interface TaskItemInput {
  description: string;
  quantity: number;
  /** Buyer-declared estimate, clearly labelled as such; the server caps and confirms it. */
  estimatedItemCostKobo?: number;
}

export interface DropoffPoint {
  lat: number;
  lng: number;
  landmark: string;
}

export interface ScheduledWindow {
  /** ISO 8601 with explicit +01:00 offset (Africa/Lagos). */
  start: string;
  end: string;
  timezone: "Africa/Lagos";
}

export interface OrderQuoteRequestDto {
  vendorId?: string;
  serviceType: string;
  items: Array<QuoteLineInput | TaskItemInput>;
  dropoffLocationId?: string;
  dropoff?: DropoffPoint;
  pickup?: DropoffPoint;
  tipKobo: number;
  urgent: boolean;
  scheduledWindow?: ScheduledWindow;
  notes?: string;
  recipient?: { name: string; phone: string };
}

export interface QuoteLineDto {
  catalogItemId?: string;
  inquiryId?: string;
  name: string;
  quantity: number;
  /** Item price plus selected option deltas, per unit. */
  unitPriceKobo: number;
  totalPriceKobo: number;
  options?: Array<{ id: string; name: string; priceDeltaKobo: number }>;
  isEstimate?: boolean;
}

export interface OrderQuoteResponseDto {
  quoteId: string;
  expiresAt: string;
  lines: QuoteLineDto[];
  subtotalKobo: number;
  packagingFeeKobo?: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  urgencyFeeKobo: number;
  vatKobo: number;
  tipKobo: number;
  totalKobo: number;
  currency: string;
}

export interface CreateOrderDto {
  quoteId: string;
  deliveryInstructions?: string;
}

export interface BackendOrderDto {
  id: string;
  orderNumber: string;
  buyerId: string;
  vendorId?: string;
  serviceType: string;
  checkoutMode: "EXPRESS" | "MANUAL";
  status: string;
  fulfillmentMode: "DELIVERY" | "PICKUP";
  campusId: string;
  pickupAddressText: string;
  dropoffAddressText: string;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  packagingFeeKobo: number;
  urgencyFeeKobo?: number;
  vatKobo?: number;
  tipKobo: number;
  totalKobo: number;
  currency: string;
  cancelReason?: string;
  scheduledWindowStart?: string;
  scheduledWindowEnd?: string;
  lineSnapshots?: Array<{
    id: string;
    name: string;
    quantity: number;
    unitPriceKobo: number;
    totalPriceKobo: number;
    optionsSnapshot?: Array<{ name: string; priceDeltaKobo: number }>;
  }>;
  vendor?: {
    id: string;
    name: string;
    slug?: string;
  };
  runner?: {
    id: string;
    name: string;
    vehicle?: string;
    phone?: string;
    status?: string;
    eta?: string;
    rating?: number;
    avatarUrl?: string | null;
  };
  pickupPin?: string;
  deliveryPin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConfirmPriceRevisionDto {
  approved: boolean;
  buyerNote?: string;
}

export interface CancelOrderDto {
  cancelReason?: string;
}

export function mapBackendOrderToDemoOrder(bo: BackendOrderDto): import("@/lib/buyer/types").DemoOrder {
  let mappedStatus: import("@/lib/buyer/types").OrderStatus = "active";
  if (bo.status === "DELIVERED") {
    mappedStatus = "completed";
  } else if (bo.status === "CANCELLED" || bo.status === "REJECTED" || bo.status === "EXPIRED") {
    mappedStatus = "cancelled";
  }

  let mappedService: import("@/lib/buyer/types").BuyerService = "food";
  if (bo.serviceType === "GROCERIES_AND_SHOPS") mappedService = "grocery";
  else if (bo.serviceType === "SEND_PACKAGE") mappedService = "package";
  else if (bo.serviceType === "CUSTOM_ERRAND") mappedService = "errand";
  else if (bo.serviceType === "COOKING_GAS") mappedService = "gas";
  else if (bo.serviceType === "PHARMACY") mappedService = "pharmacy";

  let lifecycleStage: import("@/lib/buyer/types").OrderLifecycleStage = "request_submitted";
  switch (bo.status) {
    case "SUBMITTED":
    case "DRAFT":
      lifecycleStage = "request_submitted";
      break;
    case "AWAITING_VENDOR_CONFIRMATION":
    case "PRICE_REVISION_REQUESTED":
      lifecycleStage = "vendor_confirmation";
      break;
    case "PAYMENT_REQUIRED":
    case "AWAITING_PAYMENT":
      lifecycleStage = "payment_required";
      break;
    case "PAYMENT_CONFIRMED":
      lifecycleStage = "payment_confirmed";
      break;
    case "CONFIRMED":
    case "PREPARING":
    case "PACKING":
      lifecycleStage = "preparing";
      break;
    case "READY_FOR_PICKUP":
      lifecycleStage = "ready_for_pickup";
      break;
    case "RUNNER_ASSIGNED":
      lifecycleStage = "runner_assignment";
      break;
    case "IN_TRANSIT":
      lifecycleStage = "pickup_delivery";
      break;
    case "DELIVERED":
      lifecycleStage = "delivered";
      break;
    case "REJECTED":
      lifecycleStage = "rejected";
      break;
    case "CANCELLED":
    case "EXPIRED":
      lifecycleStage = "cancelled";
      break;
  }

  const isConfirmedPaid = [
    "PAYMENT_CONFIRMED",
    "CONFIRMED",
    "PREPARING",
    "PACKING",
    "READY_FOR_PICKUP",
    "RUNNER_ASSIGNED",
    "IN_TRANSIT",
    "DELIVERED",
  ].includes(bo.status);

  const totalItems = bo.lineSnapshots?.reduce((sum, item) => sum + item.quantity, 0) || 0;
  const vendorName = bo.vendor?.name || (bo.vendorId ? "Campus Vendor" : "QuickErrand");
  const title = bo.lineSnapshots && bo.lineSnapshots.length > 0
    ? `${totalItems} item${totalItems === 1 ? "" : "s"} from ${vendorName}`
    : `Order #${bo.orderNumber}`;

  return {
    id: bo.id,
    orderNumber: bo.orderNumber,
    deliveryPin: bo.deliveryPin,
    pickupPin: bo.pickupPin,
    service: mappedService,
    title,
    vendor: vendorName,
    placedAt: bo.createdAt,
    status: mappedStatus,
    stage: bo.status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
    nextStep:
      bo.status === "AWAITING_VENDOR_CONFIRMATION"
        ? "Awaiting vendor confirmation"
        : bo.status === "AWAITING_PAYMENT"
          ? "Payment pending"
          : bo.status === "PREPARING"
            ? "Kitchen is preparing your order"
            : bo.status === "DELIVERED"
              ? "Completed"
              : "In progress",
    totalMinor: bo.totalKobo,
    checkoutMode: bo.checkoutMode === "MANUAL" ? "manual" : "express",
    lifecycleStage,
    paymentStatus: isConfirmedPaid
      ? "confirmed"
      : bo.status === "AWAITING_PAYMENT" || bo.status === "PAYMENT_REQUIRED"
        ? "required"
        : "not_required",
    fulfillment: bo.fulfillmentMode === "PICKUP" ? "pickup" : "delivery",
    deliveryAddress: bo.dropoffAddressText,
    subtotalMinor: bo.subtotalKobo,
    deliveryFeeMinor: bo.deliveryFeeKobo,
    serviceFeeMinor: bo.serviceFeeKobo,
    urgencyFeeMinor: bo.urgencyFeeKobo ?? 0,
    vatMinor: bo.vatKobo ?? 0,
    tipMinor: bo.tipKobo,
    items: bo.lineSnapshots?.map((ls) => ({
      id: ls.id,
      name: ls.name,
      quantity: ls.quantity,
      unitPriceMinor: ls.unitPriceKobo,
      options: ls.optionsSnapshot?.map((o) => o.name),
    })),
    priceRevision:
      bo.status === "PRICE_REVISION_REQUESTED"
        ? {
            previousTotalMinor: bo.subtotalKobo,
            revisedTotalMinor: bo.totalKobo,
            reason: bo.cancelReason || "Price revision proposed by vendor",
            status: "pending",
          }
        : undefined,
    runner: bo.runner
      ? {
          id: bo.runner.id,
          name: bo.runner.name,
          avatar: bo.runner.avatarUrl ?? "",
          phone: bo.runner.phone ?? "",
          rating: bo.runner.rating ?? 0,
          verified: true,
          status: bo.runner.status || "Assigned",
          eta: bo.runner.eta ?? "",
          conversationId: `order-${bo.id}`,
          liveTracking: true,
        }
      : undefined,
  };
}

export const orderApi = {
  /** Server-authoritative price. The client never computes or sends prices. */
  async getOrderQuote(dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto> {
    return apiClient<OrderQuoteResponseDto>("/orders/quote", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  /** `idempotencyKey` must be a fresh uuid per user attempt, reused on automatic retries of that attempt. */
  async createOrder(dto: CreateOrderDto, idempotencyKey: string): Promise<BackendOrderDto> {
    return apiClient<BackendOrderDto>("/orders", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(dto),
    });
  },

  async listMyOrders(): Promise<BackendOrderDto[]> {
    return apiClient<BackendOrderDto[]>("/orders/me");
  },

  async getOrder(orderId: string): Promise<BackendOrderDto> {
    return apiClient<BackendOrderDto>(`/orders/${orderId}`);
  },

  async confirmPriceRevision(orderId: string, dto: ConfirmPriceRevisionDto): Promise<BackendOrderDto> {
    return apiClient<BackendOrderDto>(`/orders/${orderId}/confirm-price`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async cancelOrder(orderId: string, dto: CancelOrderDto = {}): Promise<BackendOrderDto> {
    return apiClient<BackendOrderDto>(`/orders/${orderId}/cancel`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },
};
