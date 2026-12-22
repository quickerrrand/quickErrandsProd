import { apiClient } from "./api-client";

export interface OrderItemInputDto {
  catalogItemId?: string;
  name?: string;
  quantity: number;
  unitPriceKobo?: number;
  options?: Array<{
    name: string;
    priceDeltaKobo: number;
  }>;
}

export interface OrderQuoteRequestDto {
  campusId: string;
  vendorId?: string;
  serviceType: string;
  items: OrderItemInputDto[];
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffLatitude: number;
  dropoffLongitude: number;
  fulfillmentMode?: "DELIVERY" | "PICKUP";
  packagingFeeKobo?: number;
  tipKobo?: number;
}

export interface QuoteBreakdownDto {
  subtotalKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  packagingFeeKobo: number;
  tipKobo: number;
  totalKobo: number;
  currency: string;
  distanceMeters: number;
}

export interface OrderQuoteResponseDto {
  quoteId: string;
  checkoutMode: "EXPRESS" | "MANUAL";
  isExpressEligible: boolean;
  eligibilityReason: string;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  packagingFeeKobo: number;
  tipKobo: number;
  totalKobo: number;
  currency: string;
  expiresAt: string;
}

export interface CreateOrderDto {
  campusId: string;
  vendorId?: string;
  serviceType: string;
  checkoutMode?: "EXPRESS" | "MANUAL";
  fulfillmentMode?: "DELIVERY" | "PICKUP";
  pickupAddressText: string;
  dropoffAddressText: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffLatitude: number;
  dropoffLongitude: number;
  scheduledWindowStart?: string;
  scheduledWindowEnd?: string;
  packagingFeeKobo?: number;
  tipKobo?: number;
  items: OrderItemInputDto[];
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
    checkoutMode: bo.checkoutMode?.toLowerCase() as any,
    lifecycleStage,
    paymentStatus: isConfirmedPaid
      ? "confirmed"
      : bo.status === "AWAITING_PAYMENT" || bo.status === "PAYMENT_REQUIRED"
        ? "required"
        : "not_required",
    fulfillment: bo.fulfillmentMode?.toLowerCase() as any,
    deliveryAddress: bo.dropoffAddressText,
    subtotalMinor: bo.subtotalKobo,
    deliveryFeeMinor: bo.deliveryFeeKobo,
    serviceFeeMinor: bo.serviceFeeKobo,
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
          id: bo.runner.id || "RN-101",
          name: bo.runner.name,
          avatar: "/avatars/runner-default.jpg",
          phone: bo.runner.phone || "08012345678",
          rating: bo.runner.rating ?? 4.8,
          verified: true,
          status: bo.runner.status || "Assigned",
          eta: bo.runner.eta || "5–7 mins",
          conversationId: "conversation-runner",
          liveTracking: true,
        }
      : undefined,
  };
}

export const orderApi = {
  async getOrderQuote(dto: OrderQuoteRequestDto): Promise<OrderQuoteResponseDto> {
    return apiClient<OrderQuoteResponseDto>("/orders/quote", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async createOrder(dto: CreateOrderDto): Promise<BackendOrderDto> {
    return apiClient<BackendOrderDto>("/orders", {
      method: "POST",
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

  async simulatePayment(orderId: string): Promise<{ order: BackendOrderDto; paymentIntent: any }> {
    return apiClient<{ order: BackendOrderDto; paymentIntent: any }>(`/orders/${orderId}/simulate-payment`, {
      method: "POST",
    });
  },

  async checkRunnerCapacity(params: {
    campusId: string;
    latitude?: number;
    longitude?: number;
    serviceType?: string;
  }): Promise<{ available: boolean; eligibleRunnersCount: number; estimatedPickupMinutes: number }> {
    const q = new URLSearchParams({
      campusId: params.campusId,
      ...(params.latitude !== undefined && { latitude: params.latitude.toString() }),
      ...(params.longitude !== undefined && { longitude: params.longitude.toString() }),
      ...(params.serviceType && { serviceType: params.serviceType }),
    });
    return apiClient(`/dispatch/capacity?${q.toString()}`);
  },
};
