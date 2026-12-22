import { apiClient } from "./api-client";
import type { Vendor, Product, ProductOption, VendorKind } from "@/features/commerce/catalog";

export interface BackendOptionDto {
  id: string;
  groupId: string;
  name: string;
  priceDeltaKobo: number;
  isAvailable: boolean;
}

export interface BackendOptionGroupDto {
  id: string;
  catalogItemId: string;
  name: string;
  minSelectable: number;
  maxSelectable: number;
  options: BackendOptionDto[];
}

export interface BackendCatalogItemDto {
  id: string;
  vendorId: string;
  name: string;
  description?: string;
  priceKobo: number;
  isAvailable: boolean;
  stock?: number;
  reservedStock?: number;
  imageUrl?: string | null;
  optionGroups?: BackendOptionGroupDto[];
}

export interface BackendVendorDto {
  id: string;
  ownerId: string;
  campusId: string;
  name: string;
  slug: string;
  category: string;
  description?: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  location: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat]
  };
  addressText: string;
  phone: string;
  isVerified: boolean;
  isOpen: boolean;
  autoAcceptOrders: boolean;
  hours?: Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }>;
}

export function inferProductCategory(name: string, description?: string): string {
  const text = `${name} ${description || ""}`.toLowerCase();
  if (text.includes("rice") || text.includes("jollof") || text.includes("fried rice") || text.includes("spaghetti")) {
    return "Rice";
  }
  if (text.includes("soup") || text.includes("swallow") || text.includes("egusi") || text.includes("yam porridge") || text.includes("semovita") || text.includes("amala") || text.includes("porridge")) {
    return "Soups";
  }
  if (text.includes("drink") || text.includes("zobo") || text.includes("water") || text.includes("juice") || text.includes("coke") || text.includes("soda") || text.includes("beverage")) {
    return "Drinks";
  }
  if (text.includes("shawarma") || text.includes("wrap") || text.includes("burger")) {
    return "Shawarma & Wraps";
  }
  if (text.includes("chicken") || text.includes("beef") || text.includes("meat") || text.includes("fish") || text.includes("turkey") || text.includes("drumstick") || text.includes("suya")) {
    return "Proteins";
  }
  if (text.includes("bread") || text.includes("cake") || text.includes("pastry") || text.includes("roll")) {
    return "Bread & Bakery";
  }
  if (text.includes("snack") || text.includes("pie") || text.includes("chips") || text.includes("egg")) {
    return "Snacks & Pastries";
  }
  if (text.includes("grocery") || text.includes("noodles") || text.includes("provisions") || text.includes("milk")) {
    return "Pantry & Groceries";
  }
  return "Special Dishes";
}

/**
 * Transforms backend catalog item into frontend Product shape
 */
export function mapBackendItemToProduct(item: BackendCatalogItemDto): Product {
  const options: ProductOption[] = [];
  const seenNames = new Set<string>();
  if (item.optionGroups && item.optionGroups.length > 0) {
    for (const group of item.optionGroups) {
      for (const opt of group.options || []) {
        if (!seenNames.has(opt.name)) {
          seenNames.add(opt.name);
          options.push({
            name: opt.name,
            priceMinor: opt.priceDeltaKobo,
          });
        }
      }
    }
  }

  return {
    id: item.id,
    name: item.name,
    description: item.description || "",
    category: inferProductCategory(item.name, item.description),
    image: item.imageUrl || "/brand/quickerrand-icon.png",
    priceMinor: item.priceKobo,
    available: item.isAvailable,
    options: options.length > 0 ? options : undefined,
  };
}

/**
 * Transforms backend vendor and its catalog items into frontend Vendor shape
 */
export function mapBackendVendorToFrontend(
  vendor: BackendVendorDto,
  catalog: BackendCatalogItemDto[] = [],
): Vendor {
  const isGas = vendor.category === "COOKING_GAS";
  const kind: VendorKind = vendor.category === "GROCERIES_AND_SHOPS" || vendor.category === "PHARMACY" || isGas ? "grocery" : "food";
  const products = catalog.map(mapBackendItemToProduct);

  return {
    id: vendor.id,
    slug: vendor.slug,
    kind,
    name: vendor.name,
    category:
      vendor.category === "FOOD_AND_DRINKS"
        ? "Campus Eatery"
        : vendor.category === "PHARMACY"
          ? "Pharmacy & Wellness"
          : isGas
            ? "Gas Refill"
            : "Campus Mart",
    image: vendor.logoUrl || vendor.bannerUrl || "/brand/quickerrand-icon.png",
    rating: 4.8,
    status: vendor.isOpen ? "Open" : "Closed",
    eta: isGas ? "20–35 min" : "15–25 min",
    deliveryMinor: isGas ? 70000 : 50000,
    description: vendor.description || vendor.addressText,
    products,
    autoAcceptOrders: vendor.autoAcceptOrders,
  };
}

export interface CreateCatalogItemDto {
  name: string;
  description?: string;
  priceKobo: number;
  imageUrl?: string;
  isAvailable?: boolean;
}

export interface UpdateCatalogItemDto {
  name?: string;
  description?: string;
  priceKobo?: number;
  imageUrl?: string;
  isAvailable?: boolean;
}

export interface RevisePriceDto {
  revisedSubtotalKobo?: number;
  revisedTotalKobo?: number;
  reason: string;
}

export interface CreateVendorApplicationDto {
  campusId: string;
  name: string;
  category: "FOOD_AND_DRINKS" | "GROCERIES_AND_SHOPS" | "PHARMACY" | "COOKING_GAS";
  description?: string;
  addressText: string;
  latitude: number;
  longitude: number;
  phone: string;
}

export const vendorApi = {
  /** Returns only businesses owned by the authenticated vendor account. */
  async listMyVendors(): Promise<BackendVendorDto[]> {
    return apiClient<BackendVendorDto[]>("/vendors/mine");
  },

  async listVendors(campusId: string): Promise<BackendVendorDto[]> {
    return apiClient<BackendVendorDto[]>(`/campuses/${campusId}/vendors`);
  },

  async getVendor(idOrSlug: string): Promise<BackendVendorDto> {
    return apiClient<BackendVendorDto>(`/vendors/${idOrSlug}`);
  },

  async getVendorCatalog(vendorId: string): Promise<BackendCatalogItemDto[]> {
    return apiClient<BackendCatalogItemDto[]>(`/vendors/${vendorId}/catalog`);
  },

  async getHydratedVendor(vendorIdOrSlug: string): Promise<Vendor> {
    const vendor = await this.getVendor(vendorIdOrSlug);
    const catalog = await this.getVendorCatalog(vendor.id);
    return mapBackendVendorToFrontend(vendor, catalog);
  },

  async createVendor(dto: CreateVendorApplicationDto): Promise<BackendVendorDto> {
    return apiClient<BackendVendorDto>("/vendors", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async updateVendor(vendorId: string, dto: Partial<BackendVendorDto>): Promise<BackendVendorDto> {
    return apiClient<BackendVendorDto>(`/vendors/${vendorId}`, {
      method: "PATCH",
      body: JSON.stringify(dto),
    });
  },

  async addCatalogItem(vendorId: string, dto: CreateCatalogItemDto): Promise<BackendCatalogItemDto> {
    return apiClient<BackendCatalogItemDto>(`/vendors/${vendorId}/catalog/items`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async updateCatalogItem(vendorId: string, itemId: string, dto: UpdateCatalogItemDto): Promise<BackendCatalogItemDto> {
    return apiClient<BackendCatalogItemDto>(`/vendors/${vendorId}/catalog/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(dto),
    });
  },

  async deleteCatalogItem(vendorId: string, itemId: string): Promise<void> {
    return apiClient<void>(`/vendors/${vendorId}/catalog/items/${itemId}`, {
      method: "DELETE",
    });
  },

  async listVendorOrders(vendorId: string): Promise<import("./order.api").BackendOrderDto[]> {
    return apiClient<import("./order.api").BackendOrderDto[]>(`/vendors/${vendorId}/orders`);
  },

  async updateOrderStatus(vendorId: string, orderId: string, status: string, cancelReason?: string): Promise<any> {
    return apiClient<any>(`/vendors/${vendorId}/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, cancelReason }),
    });
  },

  async reviseOrderPrice(vendorId: string, orderId: string, dto: RevisePriceDto): Promise<any> {
    return apiClient<any>(`/vendors/${vendorId}/orders/${orderId}/revise-price`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },
};

export function mapBackendOrderToVendorOrder(
  bo: import("./order.api").BackendOrderDto,
  businessId: string,
): import("@/features/vendor/vendor-types").VendorOrder {
  let mappedStatus: import("@/features/vendor/vendor-types").VendorOrderStatus = "Awaiting response";
  switch (bo.status) {
    case "SUBMITTED":
    case "AWAITING_VENDOR_CONFIRMATION":
      mappedStatus = "Awaiting response";
      break;
    case "PRICE_REVISION_REQUESTED":
      mappedStatus = "Price revision requested";
      break;
    case "AWAITING_PAYMENT":
    case "PAYMENT_REQUIRED":
      mappedStatus = "Awaiting buyer payment";
      break;
    case "PAYMENT_CONFIRMED":
    case "CONFIRMED":
    case "PREPARING":
      mappedStatus = "Preparing";
      break;
    case "PACKING":
      mappedStatus = "Packing";
      break;
    case "READY_FOR_PICKUP":
      mappedStatus = "Ready for pickup";
      break;
    case "RUNNER_ASSIGNED":
      mappedStatus = "In fulfilment";
      break;
    case "IN_TRANSIT":
      mappedStatus = "In transit";
      break;
    case "DELIVERED":
      mappedStatus = "Completed";
      break;
    case "REJECTED":
      mappedStatus = "Rejected";
      break;
    case "CANCELLED":
      mappedStatus = "Cancelled";
      break;
    case "EXPIRED":
      mappedStatus = "Expired";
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

  const detail =
    bo.lineSnapshots && bo.lineSnapshots.length > 0
      ? bo.lineSnapshots.map((item) => `${item.name} × ${item.quantity}`).join(" · ")
      : "Order items";

  const totalItems = bo.lineSnapshots?.reduce((sum, item) => sum + item.quantity, 0) || 0;
  const title =
    bo.lineSnapshots && bo.lineSnapshots.length > 0
      ? `${bo.lineSnapshots[0].name}${totalItems > 1 ? ` +${totalItems - 1} more` : ""}`
      : `Order #${bo.orderNumber}`;

  return {
    id: bo.id,
    businessId,
    service:
      bo.serviceType === "PHARMACY"
        ? "Pharmacy"
        : bo.serviceType === "GROCERIES_AND_SHOPS"
          ? "Groceries & Shops"
          : "Food & Drinks",
    title,
    buyerName: (bo as any).buyer?.name || (bo as any).buyer?.email || "Campus Student",
    timing: bo.scheduledWindowStart ? "Scheduled" : "ASAP",
    scheduledWindow: bo.scheduledWindowStart
      ? `${new Date(bo.scheduledWindowStart).toLocaleTimeString()} WAT`
      : undefined,
    totalMinor: bo.totalKobo,
    payment: isConfirmedPaid
      ? "Payment confirmed"
      : bo.status === "AWAITING_PAYMENT" || bo.status === "PAYMENT_REQUIRED"
        ? "Awaiting buyer payment"
        : "Not paid",
    status: mappedStatus,
    detail,
    placedAt: bo.createdAt,
    fulfillment: bo.fulfillmentMode === "PICKUP" ? "Pickup" : "QuickErrand delivery",
    fulfillmentReadiness: ["READY_FOR_PICKUP", "RUNNER_ASSIGNED", "IN_TRANSIT", "DELIVERED"].includes(bo.status)
      ? "ready"
      : "awaiting_dispatch",
    checkoutMode: bo.checkoutMode?.toLowerCase() as any,
    orderNumber: bo.orderNumber,
    rawStatus: bo.status,
    pickupHandoverComplete: bo.status === "IN_TRANSIT" || bo.status === "DELIVERED",
    pickupPin: bo.pickupPin,
    deliveryPin: bo.deliveryPin,
    runner: bo.runner,
  };
}

export function mapBackendCatalogItemToVendorProduct(
  item: BackendCatalogItemDto,
  categoryId = "general",
): import("@/features/vendor/vendor-types").VendorProduct {
  return {
    id: item.id,
    name: item.name,
    description: item.description || "",
    image: item.imageUrl || "/brand/quickerrand-icon.png",
    categoryId,
    priceMinor: item.priceKobo,
    status: item.isAvailable ? "Available" : "Out of stock",
    stock: item.stock ?? 10,
    addOns: item.optionGroups?.flatMap((group) =>
      group.options.map((opt) => ({
        name: opt.name,
        priceMinor: opt.priceDeltaKobo,
      })),
    ),
  };
}
