export type BuyerService =
  "food" | "grocery" | "package" | "errand" | "gas" | "pharmacy";

export type CheckoutMode = "express" | "manual";

export type OrderStatus = "active" | "scheduled" | "completed" | "cancelled";

export type OrderLifecycleStage =
  | "request_submitted"
  | "vendor_confirmation"
  | "payment_required"
  | "payment_confirmed"
  | "preparing"
  | "runner_assignment"
  | "pickup_delivery"
  | "ready_for_pickup"
  | "delivered"
  | "rejected"
  | "payment_failed"
  | "runner_unavailable"
  | "cancelled";

export interface OrderLifecycleEvent {
  stage: OrderLifecycleStage;
  occurredAt: string;
  label?: string;
}

export interface OrderItemSnapshot {
  id: string;
  name: string;
  image?: string;
  quantity: number;
  unitPriceMinor: number;
  options?: string[];
}

export interface AssignedRunner {
  id: string;
  name: string;
  avatar: string;
  phone: string;
  rating: number;
  verified: boolean;
  status: string;
  eta?: string;
  conversationId?: string;
  liveTracking?: boolean;
}

export interface CartItem {
  id: string;
  productId: string;
  vendorId: string;
  vendorName: string;
  name: string;
  image: string;
  unitPriceMinor: number;
  quantity: number;
  options: string[];
  /** Set when the line came from an approved vendor inquiry quote. */
  inquiryId?: string;
  /** Catalog option ids sent to the quote endpoint; prices are never sent. */
  optionIds?: string[];
  optionsDetails?: Array<{ name: string; priceDeltaKobo: number }>;
  service?: BuyerService;
  regulated?: boolean;
  deliveryEligible?: boolean;
}

export interface DemoOrder {
  id: string;
  orderNumber?: string;
  deliveryPin?: string;
  pickupPin?: string;
  service: BuyerService;
  title: string;
  vendor?: string;
  placedAt: string;
  status: OrderStatus;
  stage: string;
  nextStep: string;
  totalMinor: number;
  checkoutMode?: CheckoutMode;
  scheduledWindow?: string;
  refundStatus?: "processing" | "completed" | "failed";
  lifecycleStage?: OrderLifecycleStage;
  lifecycleHistory?: OrderLifecycleEvent[];
  fulfillment?: "delivery" | "pickup";
  items?: OrderItemSnapshot[];
  deliveryAddress?: string;
  deliveryInstructions?: string;
  runnerPreference?: string;
  urgent?: boolean;
  subtotalMinor?: number;
  deliveryFeeMinor?: number;
  serviceFeeMinor?: number;
  urgencyFeeMinor?: number;
  vatMinor?: number;
  tipMinor?: number;
  finalPriceMinor?: number;
  priceRevision?: {
    previousTotalMinor: number;
    revisedTotalMinor: number;
    reason: string;
    status: "pending" | "approved" | "declined";
  };
  paymentStatus?: "not_required" | "required" | "confirmed" | "failed";
  vendorConversationId?: string;
  runner?: AssignedRunner;
  failureReason?: string;
}

export interface WalletActivity {
  id: string;
  kind: "payment" | "refund";
  label: string;
  orderId: string;
  amountMinor: number;
  status: "pending" | "completed" | "failed";
  occurredAt: string;
}

export interface Quote {
  id: string;
  itemName: string;
  vendorId: string;
  vendorName: string;
  quantity: number;
  unitPriceMinor: number;
  image: string;
  expiresAt: string;
  status: "pending" | "approved" | "expired";
}

export interface ChatMessage {
  id: string;
  sender: "buyer" | "vendor" | "runner" | "support";
  body: string;
  sentAt: string;
}

export interface Conversation {
  id: string;
  type: "vendor" | "runner" | "support";
  title: string;
  subtitle: string;
  unread: boolean;
  messages: ChatMessage[];
  quote?: Quote;
  orderId?: string;
}

export interface SavedPlace {
  id: string;
  label: string;
  address: string;
  instructions?: string;
  landmark?: string;
  isDefault?: boolean;
}

export interface BuyerProfile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  campus: string;
  avatar: string;
  places: SavedPlace[];
  notificationsEnabled: boolean;
  isRunner?: boolean;
  runnerApplication?: RunnerApplication;
}

export interface RunnerApplication {
  status: "submitted" | "under_review" | "changes_requested" | "approved" | "rejected";
  submittedAt: string;
  studentId: string;
  transport: RunnerProfile["work"]["transport"];
  services: RunnerService[];
  gasOptIn: boolean;
  safetyAcknowledged: boolean;
  ageConfirmed: boolean;
  termsAccepted: boolean;
  zones: string[];
  profilePhoto: string;
  identityDocument: {
    type: "Student ID Card" | "National ID";
    fileName: string;
    preview: string;
  };
  transportDocument?: { fileName: string; preview: string };
  reviewNote?: string;
}

export type RunnerKycStatus = "verified" | "pending" | "rejected";
export type RunnerGasStatus = "not_qualified" | "pending" | "approved";
export type RunnerPayoutStatus = "verified" | "pending";
export type RunnerService = Exclude<BuyerService, "gas">;
export type RunnerPayoutRequestStatus =
  | "pending"
  | "processing"
  | "paid"
  | "failed"
  | "reversed";
export type RunnerTransferChargePolicy = "absorbed_by_platform";

export interface RunnerPayoutFeePolicy {
  id: string;
  version: number;
  enabled: boolean;
  /** Basis points: 300 means 3.00%. */
  percentageBasisPoints: number;
  minimumFeeMinor: number;
  maximumFeeMinor: number;
  minimumWithdrawalMinor: number;
  transferChargePolicy: RunnerTransferChargePolicy;
  effectiveAt: string;
}

export interface RunnerPayoutFeePolicyHistoryEntry {
  policy: RunnerPayoutFeePolicy;
  changedAt: string;
}

export interface RunnerPayoutFeeSnapshot {
  policyId: string;
  policyVersion: number;
  effectiveAt: string;
  enabled: boolean;
  percentageBasisPoints: number;
  minimumFeeMinor: number;
  maximumFeeMinor: number;
  transferChargePolicy: RunnerTransferChargePolicy;
}

export interface RunnerPayout {
  id: string;
  /** Legacy-compatible gross payout amount. */
  amountMinor: number;
  grossAmountMinor: number;
  platformFeeMinor: number;
  otherChargesMinor: number;
  netAmountMinor: number;
  feePolicySnapshot: RunnerPayoutFeeSnapshot;
  status: RunnerPayoutRequestStatus;
  requestedAt: string;
  statusUpdatedAt: string;
  restoredAt?: string;
}

export interface RunnerProfile {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  bio: string;
  avatar: string;
  campus: string;
  kyc: {
    status: RunnerKycStatus;
    institution: string;
    studentId: string;
    ninMasked: string;
    rejectionReason?: string;
  };
  notifications: {
    jobAlerts: boolean;
    sound: boolean;
    sms: boolean;
  };
  security: {
    twoFactor: boolean;
    loginAlerts: boolean;
    otherSessions: number;
  };
  work: {
    transport: "Bicycle" | "Motorcycle" | "Car" | "On foot";
    vehiclePlate: string;
    services: RunnerService[];
    gasStatus: RunnerGasStatus;
    availabilityStart: string;
    availabilityEnd: string;
    availabilityDays: string[];
    serviceAreas: string[];
  };
  payout: {
    bank: string;
    accountName: string;
    last4: string;
    status: RunnerPayoutStatus;
    schedule: "daily" | "weekly";
  };
  wallet: {
    pendingMinor: number;
    availableMinor: number;
    tipsMinor: number;
    payouts: RunnerPayout[];
  };
}

export interface BuyerDemoState {
  version: 1;
  isSignedIn: boolean;
  cart: CartItem[];
  orders: DemoOrder[];
  walletActivities: WalletActivity[];
  conversations: Conversation[];
  profile: BuyerProfile;
  runnerProfile: RunnerProfile;
  runnerPayoutFeePolicy: RunnerPayoutFeePolicy;
  runnerPayoutFeePolicyHistory: RunnerPayoutFeePolicyHistoryEntry[];
}

export interface CreateOrderInput {
  id: string;
  service: BuyerService;
  title: string;
  vendor?: string;
  totalMinor: number;
  scheduledWindow?: string;
  recordPaymentActivity?: boolean;
  occurredAt: string;
  fulfillment?: "delivery" | "pickup";
  items?: OrderItemSnapshot[];
  deliveryAddress?: string;
  deliveryInstructions?: string;
  runnerPreference?: string;
  urgent?: boolean;
  subtotalMinor?: number;
  deliveryFeeMinor?: number;
  serviceFeeMinor?: number;
  urgencyFeeMinor?: number;
  tipMinor?: number;
  vendorConversationId?: string;
  checkoutMode?: CheckoutMode;
  lifecycleStage?: OrderLifecycleStage;
  paymentStatus?: "not_required" | "required" | "confirmed" | "failed";
}

export type BuyerDemoAction =
  | { type: "HYDRATE"; state: BuyerDemoState }
  | { type: "SIGN_IN" }
  | { type: "SIGN_OUT" }
  | { type: "ADD_CART_ITEM"; item: CartItem }
  | { type: "SET_CART_QUANTITY"; itemId: string; quantity: number }
  | { type: "CLEAR_CART" }
  | { type: "CREATE_ORDER"; input: CreateOrderInput; clearCart?: boolean }
  | { type: "CANCEL_ORDER"; orderId: string; occurredAt: string }
  | { type: "APPROVE_ORDER_PRICE"; orderId: string }
  | { type: "PAY_ORDER"; orderId: string; occurredAt: string }
  | { type: "APPROVE_QUOTE"; conversationId: string; cartItem: CartItem }
  | { type: "SEND_MESSAGE"; conversationId: string; message: ChatMessage }
  | { type: "UPDATE_PROFILE"; profile: Partial<BuyerProfile> }
  | { type: "SUBMIT_RUNNER_APPLICATION"; application: Omit<RunnerApplication, "status" | "submittedAt">; submittedAt: string }
  | { type: "REVIEW_RUNNER_APPLICATION"; status: Exclude<RunnerApplication["status"], "submitted">; reviewNote?: string }
  | {
      type: "UPDATE_RUNNER_PROFILE";
      profile: Partial<
        Pick<
          RunnerProfile,
          | "firstName"
          | "lastName"
          | "email"
          | "phone"
          | "bio"
          | "avatar"
          | "campus"
        >
      >;
    }
  | {
      type: "UPDATE_RUNNER_NOTIFICATIONS";
      notifications: RunnerProfile["notifications"];
    }
  | {
      type: "UPDATE_RUNNER_SECURITY";
      security: Pick<RunnerProfile["security"], "twoFactor" | "loginAlerts">;
    }
  | { type: "TERMINATE_RUNNER_SESSIONS" }
  | { type: "REQUEST_RUNNER_KYC_REVIEW"; studentId: string }
  | {
      type: "UPDATE_RUNNER_WORK";
      work: Partial<
        Pick<
          RunnerProfile["work"],
          | "transport"
          | "vehiclePlate"
          | "services"
          | "availabilityStart"
          | "availabilityEnd"
          | "availabilityDays"
          | "serviceAreas"
        >
      >;
    }
  | { type: "REQUEST_GAS_ELIGIBILITY" }
  | {
      type: "UPDATE_RUNNER_PAYOUT";
      payout: Pick<
        RunnerProfile["payout"],
        "bank" | "accountName" | "last4" | "schedule"
      >;
    }
  | { type: "VERIFY_RUNNER_PAYOUT" }
  | {
      type: "REQUEST_RUNNER_PAYOUT";
      id: string;
      amountMinor: number;
      requestedAt: string;
    }
  | {
      type: "SET_RUNNER_PAYOUT_STATUS";
      payoutId: string;
      status: RunnerPayoutRequestStatus;
      occurredAt: string;
    }
  | {
      type: "UPDATE_RUNNER_PAYOUT_FEE_POLICY";
      policy: RunnerPayoutFeePolicy;
      changedAt: string;
    }
  | { type: "ADD_PLACE"; place: SavedPlace }
  | { type: "UPDATE_PLACE"; place: SavedPlace }
  | { type: "REMOVE_PLACE"; placeId: string }
  | { type: "SET_DEFAULT_PLACE"; placeId: string }
  | { type: "ENSURE_CONVERSATION"; conversation: Conversation }
  | { type: "SYNC_CONVERSATION_MESSAGES"; conversationId: string; messages: ChatMessage[]; quote?: Quote }
  | { type: "RESET_DEMO" };
