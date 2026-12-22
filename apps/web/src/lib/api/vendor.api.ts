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
  isRequired?: boolean;
  sortOrder?: number;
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
  status?: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  bankCode?: string | null;
  bankAccountLast4?: string | null;
  bankAccountChangedAt?: string | null;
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
  category: "FOOD_AND_DRINKS" | "GROCERIES_AND_SHOPS" | "COOKING_GAS";
  description?: string;
  addressText: string;
  latitude: number;
  longitude: number;
  phone: string;
  /** Private storage keys from POST /uploads/presign (purpose VENDOR_DOCUMENT). */
  documents?: Array<{ type: "CAC" | "NAFDAC" | "FOOD_PERMIT"; key: string }>;
  acceptedTermsVersion?: string;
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

  async updateOrderStatus(vendorId: string, orderId: string, status: string, cancelReason?: string): Promise<import("./order.api").BackendOrderDto> {
    return apiClient<import("./order.api").BackendOrderDto>(`/vendors/${vendorId}/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, cancelReason }),
    });
  },

  async reviseOrderPrice(vendorId: string, orderId: string, dto: RevisePriceDto): Promise<import("./order.api").BackendOrderDto> {
    return apiClient<import("./order.api").BackendOrderDto>(`/vendors/${vendorId}/orders/${orderId}/revise-price`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  addOptionGroup(vendorId: string, itemId: string, dto: { name: string; minSelectable: number; maxSelectable: number }): Promise<BackendOptionGroupDto> {
    return apiClient<BackendOptionGroupDto>(`/vendors/${vendorId}/catalog/items/${itemId}/option-groups`, { method: "POST", body: JSON.stringify(dto) });
  },

  /** Field names per the go-live contract (minSelections/maxSelections), not the create DTO's minSelectable. */
  updateOptionGroup(vendorId: string, groupId: string, dto: OptionGroupPatch): Promise<BackendOptionGroupDto> {
    return apiClient<BackendOptionGroupDto>(`/vendors/${vendorId}/catalog/option-groups/${groupId}`, { method: "PATCH", body: JSON.stringify(dto) });
  },

  deleteOptionGroup(vendorId: string, groupId: string): Promise<void> {
    return apiClient<void>(`/vendors/${vendorId}/catalog/option-groups/${groupId}`, { method: "DELETE" });
  },

  addOption(vendorId: string, groupId: string, dto: { name: string; priceDeltaKobo: number; isAvailable?: boolean }): Promise<BackendOptionDto> {
    return apiClient<BackendOptionDto>(`/vendors/${vendorId}/catalog/option-groups/${groupId}/options`, { method: "POST", body: JSON.stringify(dto) });
  },

  updateOption(vendorId: string, optionId: string, dto: Partial<Pick<BackendOptionDto, "name" | "priceDeltaKobo" | "isAvailable">>): Promise<BackendOptionDto> {
    return apiClient<BackendOptionDto>(`/vendors/${vendorId}/catalog/options/${optionId}`, { method: "PATCH", body: JSON.stringify(dto) });
  },

  deleteOption(vendorId: string, optionId: string): Promise<void> {
    return apiClient<void>(`/vendors/${vendorId}/catalog/options/${optionId}`, { method: "DELETE" });
  },

  listMembers(vendorId: string): Promise<VendorMemberDto[]> {
    return apiClient<VendorMemberDto[] | { data: VendorMemberDto[] }>(`/vendors/${vendorId}/members`).then((r) => (Array.isArray(r) ? r : (r?.data ?? [])));
  },

  /** 404 with code ACCOUNT_NOT_FOUND when no QuickErrand account has this phone. */
  addMember(vendorId: string, dto: { phone: string; role: VendorStaffRole }): Promise<VendorMemberDto> {
    return apiClient<VendorMemberDto>(`/vendors/${vendorId}/members`, { method: "POST", body: JSON.stringify(dto) });
  },

  updateMemberRole(vendorId: string, memberId: string, role: VendorStaffRole): Promise<VendorMemberDto> {
    return apiClient<VendorMemberDto>(`/vendors/${vendorId}/members/${memberId}`, { method: "PATCH", body: JSON.stringify({ role }) });
  },

  removeMember(vendorId: string, memberId: string): Promise<void> {
    return apiClient<void>(`/vendors/${vendorId}/members/${memberId}`, { method: "DELETE" });
  },

  /** Paystack bank list (server-cached). */
  listBanks(): Promise<BankDto[]> {
    return apiClient<BankDto[] | { data: BankDto[] }>("/banks").then((r) => (Array.isArray(r) ? r : (r?.data ?? [])));
  },

  /** `payoutsEnabled` is only true when the server says so (ENABLE_PAYOUTS); unknown is treated as paused. */
  listVendorPayouts(vendorId: string): Promise<{ payouts: VendorPayoutDto[]; payoutsEnabled: boolean }> {
    return apiClient<VendorPayoutDto[] | { data: VendorPayoutDto[]; payoutsEnabled?: boolean }>(`/payouts/me?vendorId=${encodeURIComponent(vendorId)}&limit=50`).then((r) =>
      Array.isArray(r) ? { payouts: r, payoutsEnabled: false } : { payouts: r?.data ?? [], payoutsEnabled: r?.payoutsEnabled === true },
    );
  },

  /** Name check before saving a bank account. Not in the go-live contract yet (requested from API owners). */
  resolveBankAccount(bankCode: string, accountNumber: string): Promise<{ accountName: string }> {
    return apiClient<{ accountName: string }>(`/banks/resolve?bankCode=${encodeURIComponent(bankCode)}&accountNumber=${encodeURIComponent(accountNumber)}`);
  },

  /** Caller's role + permission strings in this vendor (server-derived; never assume Owner). */
  getMyMembership(vendorId: string): Promise<VendorMembershipDto> {
    return apiClient<VendorMembershipDto>(`/vendors/${vendorId}/me`);
  },

  /** Times are HH:MM wall-clock in Africa/Lagos (WAT); dayOfWeek 0 = Sunday. */
  setHours(vendorId: string, hours: VendorHoursDto[]): Promise<VendorHoursDto[]> {
    return apiClient<VendorHoursDto[]>(`/vendors/${vendorId}/hours`, { method: "PUT", body: JSON.stringify({ hours }) });
  },

  /**
   * Owner-only; server re-checks the password, resolves the account name with the bank, stores only bank code + last 4
   * and holds payouts for 48h. Send `accountName` = the name the owner confirmed so the server can reject a mismatch.
   */
  changeBankAccount(vendorId: string, dto: { bankCode: string; accountNumber: string; password: string; accountName?: string }) {
    return apiClient<{ bankCode?: string | null; bankAccountLast4?: string | null; bankAccountChangedAt?: string | null; accountName?: string | null; bankAccountName?: string | null }>(
      `/vendors/${vendorId}/bank-account`,
      { method: "PUT", body: JSON.stringify(dto) },
    );
  },

  /** Pickup orders: vendor hands over after the buyer reads out their PIN. */
  handOverPickup(vendorId: string, orderId: string, pin: string): Promise<import("./order.api").BackendOrderDto> {
    return apiClient<import("./order.api").BackendOrderDto>(`/vendors/${vendorId}/orders/${orderId}/handover`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    });
  },

  listInquiries(vendorId: string): Promise<VendorInquiryDto[]> {
    return apiClient<VendorInquiryDto[]>(`/inquiries/vendor/${encodeURIComponent(vendorId)}`);
  },

  replyToInquiry(inquiryId: string, text: string): Promise<VendorInquiryDto> {
    return apiClient<VendorInquiryDto>(`/inquiries/${encodeURIComponent(inquiryId)}/reply`, { method: "POST", body: JSON.stringify({ text }) });
  },

  quoteInquiry(inquiryId: string, quote: { item: string; quantity: number; priceMinor: number; expiresAt: string }): Promise<VendorInquiryDto> {
    return apiClient<VendorInquiryDto>(`/inquiries/${encodeURIComponent(inquiryId)}/quote`, { method: "POST", body: JSON.stringify(quote) });
  },
};

export interface VendorMembershipDto {
  role: "OWNER" | "MANAGER" | "STAFF";
  permissions: string[];
}

export interface VendorHoursDto {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isClosed?: boolean;
}

export interface VendorInquiryDto {
  id: string;
  vendorId: string;
  buyerName: string;
  body: string;
  status: string;
  quote?: { item: string; quantity: number; priceMinor: number; expiresAt: string; status?: string } | null;
  messages?: Array<{ id: string; author: "buyer" | "vendor"; body: string; createdAt: string }>;
  unread?: boolean;
  createdAt: string;
}

export type OptionGroupPatch = Partial<{ name: string; isRequired: boolean; minSelections: number; maxSelections: number; sortOrder: number }>;

export type VendorStaffRole = "MANAGER" | "STAFF";

export interface VendorMemberDto {
  id: string;
  accountId?: string;
  role: "OWNER" | VendorStaffRole;
  fullName?: string | null;
  phone?: string | null;
  account?: { fullName?: string | null; phone?: string | null } | null;
  createdAt?: string;
}

export interface BankDto {
  code: string;
  name: string;
}

export interface VendorPayoutDto {
  id: string;
  amountKobo: number;
  status: "PENDING" | "HELD" | "PROCESSING" | "PAID" | "FAILED" | "REVERSED";
  scheduledFor?: string | null;
  paidAt?: string | null;
  failureReason?: string | null;
}
