export type VendorBusinessType =
  "food" | "grocery" | "pharmacy" | "gas" | "laundry";
export type VendorRole =
  "Owner" | "Manager" | "Order Staff" | "Catalog Staff" | "Finance Staff";

export type VendorStoreStatus = "Open" | "Busy" | "Paused" | "Closed";
export type VendorProductStatus =
  "Available" | "Out of stock" | "Hidden" | "Archived";
export type VendorOrderStatus =
  | "Awaiting response"
  | "Awaiting buyer payment"
  | "Price revision requested"
  | "Preparing"
  | "Packing"
  | "Refill in progress"
  | "Ready for return"
  | "Ready for pickup"
  | "In fulfilment"
  | "In transit"
  | "Completed"
  | "Cancelled"
  | "Expired"
  | "Rejected";
export type VendorInquiryStatus = "Awaiting quote" | "Quoted" | "Closed";
export type VendorVerificationStatus = "verified" | "pending" | "expired";

export interface VendorCategory {
  id: string;
  name: string;
  status: "Active" | "Hidden" | "Archived";
}

export interface VendorProduct {
  id: string;
  name: string;
  description: string;
  image: string;
  categoryId: string;
  priceMinor: number;
  status: VendorProductStatus;
  stock?: number;
  brand?: string;
  size?: string;
  variants?: Array<{ name: string; priceMinor: number; required?: boolean }>;
  variantSelection?: { required: boolean };
  addOns?: Array<{ name: string; priceMinor: number }>;
  addOnSelection?: {
    required: boolean;
    minSelections: number;
    maxSelections: number;
  };
  preparationMinutes?: number;
  mealPeriod?: "All day" | "Breakfast" | "Lunch" | "Dinner";
  cylinderSizes?: string[];
  lowStockThreshold?: number;
  restricted?: boolean;
  regulated?: boolean;
  expiryDate?: string;
  pricePerKgMinor?: number;
}

export interface VendorBusinessProfile {
  name: string;
  category: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  logo: string;
  banner: string;
}

export interface VendorStaffMember {
  id: string;
  name: string;
  email: string;
  role: VendorRole | "Orders only" | "Catalog only";
  status: "Active" | "Invited";
}

export interface VendorDocument {
  id: string;
  name: string;
  type: string;
  expiry: string;
  status: VendorVerificationStatus;
}

export interface VendorSettings {
  profile: VendorBusinessProfile;
  verification: VendorVerificationStatus;
  documents: VendorDocument[];
  settlement: {
    bank: string;
    accountName: string;
    last4: string;
    cadence: "Daily" | "Weekly";
    status: "verified" | "pending" | "not connected";
  };
  staff: VendorStaffMember[];
  notifications: {
    orders: boolean;
    inquiries: boolean;
    messages: boolean;
    cancellations: boolean;
    settlements: boolean;
  };
  service: {
    pickup: boolean;
    delivery: boolean;
    inquiries: boolean;
    prepMinutes?: number;
    handlingNote: string;
  };
  security: { twoFactor: boolean; loginAlerts: boolean };
}

export interface VendorBusiness {
  id: string;
  type: VendorBusinessType;
  status: VendorStoreStatus;
  categories: VendorCategory[];
  products: VendorProduct[];
  hours: Array<{ day: string; enabled: boolean; open: string; close: string }>;
  settings: VendorSettings;
  capabilities: VendorCapabilities;
}

export interface VendorCapabilities {
  supportsCatalog: boolean;
  supportsQuotes: boolean;
  supportsScheduledOrders: boolean;
  supportsRunnerDelivery: boolean;
  requiresComplianceReview: boolean;
  allowsRestrictedProducts: boolean;
  workflow: "kitchen" | "grocery" | "pharmacy" | "gas" | "laundry";
}

export interface VendorOrder {
  id: string;
  businessId: string;
  service: string;
  title: string;
  buyerName: string;
  timing: "ASAP" | "Scheduled";
  scheduledWindow?: string;
  totalMinor: number;
  payment: "Awaiting buyer payment" | "Payment confirmed" | "Not paid";
  status: VendorOrderStatus;
  detail: string;
  placedAt: string;
  fulfillment?:
    "Pickup" | "QuickErrand delivery" | "Approved provider delivery";
  fulfillmentReadiness?: "ready" | "awaiting_dispatch" | "specialist_review";
  customerPhone?: string;
  deliveryNote?: string;
  activity?: Array<{ label: string; at: string; detail: string }>;
  exception?:
    | "payment_failed"
    | "runner_unavailable"
    | "stock_unavailable"
    | "refund_pending";
  checkoutMode?: "express" | "manual";
  orderNumber?: string;
  rawStatus?: string;
  pickupHandoverComplete?: boolean;
  pickupPin?: string;
  deliveryPin?: string;
  runner?: {
    id: string;
    name: string;
    vehicle?: string;
    phone?: string;
    status?: string;
    jobStatus?: string;
    eta?: string;
    rating?: number;
  } | null;
}

export interface VendorQuote {
  item: string;
  quantity: number;
  priceMinor: number;
  expiresAt: string;
  status?: "pending" | "approved";
}

export interface VendorInquiry {
  id: string;
  businessId: string;
  buyerName: string;
  body: string;
  status: VendorInquiryStatus;
  createdAt: string;
  quote?: VendorQuote;
  unread?: boolean;
  messages?: Array<{
    id: string;
    author: "buyer" | "vendor";
    body: string;
    createdAt: string;
  }>;
}

export interface VendorNotification {
  id: string;
  businessId: string;
  category:
    | "order"
    | "inquiry"
    | "payment"
    | "availability"
    | "verification"
    | "settlement";
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  href?: string;
}

export interface VendorSettlement {
  id: string;
  businessId: string;
  reference: string;
  amountMinor: number;
  status: "Pending reconciliation" | "Settled" | "Adjustment";
  occurredAt: string;
}

export interface VendorWorkspaceState {
  selectedBusinessId: string;
  activeRole: VendorRole;
  businesses: VendorBusiness[];
  orders: VendorOrder[];
  inquiries: VendorInquiry[];
  settlements: VendorSettlement[];
  notifications: VendorNotification[];
}
