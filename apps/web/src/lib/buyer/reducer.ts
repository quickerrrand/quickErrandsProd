import { initialBuyerDemoState, initialBuyerState } from "./fixtures";
import type {
  BuyerDemoAction,
  BuyerDemoState,
  Conversation,
  RunnerPayoutFeePolicy,
  RunnerProfile,
  RunnerService,
} from "./types";

export function calculateRunnerPayoutBreakdown(
  grossAmountMinor: number,
  policy: RunnerPayoutFeePolicy,
) {
  const gross = Math.floor(grossAmountMinor);
  if (!Number.isFinite(gross) || gross <= 0) {
    return { grossAmountMinor: 0, platformFeeMinor: 0, otherChargesMinor: 0, netAmountMinor: 0 };
  }
  let platformFeeMinor = 0;
  if (policy.enabled) {
    platformFeeMinor = Math.floor(
      (gross * policy.percentageBasisPoints) / 10_000,
    );
    platformFeeMinor = Math.max(platformFeeMinor, policy.minimumFeeMinor);
    if (policy.maximumFeeMinor > 0) {
      platformFeeMinor = Math.min(platformFeeMinor, policy.maximumFeeMinor);
    }
    platformFeeMinor = Math.min(platformFeeMinor, gross);
  }
  const otherChargesMinor = 0;
  return {
    grossAmountMinor: gross,
    platformFeeMinor,
    otherChargesMinor,
    netAmountMinor: gross - platformFeeMinor - otherChargesMinor,
  };
}

function policyEffectiveAt(
  currentPolicy: RunnerPayoutFeePolicy,
  history: BuyerDemoState["runnerPayoutFeePolicyHistory"],
  instant: string,
) {
  const requestedAt = Date.parse(instant);
  const candidates = [currentPolicy, ...history.map(({ policy }) => policy)]
    .filter((policy, index, policies) =>
      policies.findIndex((item) => item.id === policy.id) === index,
    )
    .filter((policy) => Date.parse(policy.effectiveAt) <= requestedAt)
    .sort(
      (left, right) =>
        Date.parse(right.effectiveAt) - Date.parse(left.effectiveAt) ||
        right.version - left.version,
    );

  return candidates[0] ?? currentPolicy;
}

function isValidRunnerPayoutFeePolicy(policy: RunnerPayoutFeePolicy) {
  return (
    Number.isInteger(policy.version) &&
    policy.version > 0 &&
    Number.isInteger(policy.percentageBasisPoints) &&
    policy.percentageBasisPoints >= 0 &&
    policy.percentageBasisPoints <= 10_000 &&
    Number.isInteger(policy.minimumFeeMinor) &&
    policy.minimumFeeMinor >= 0 &&
    Number.isInteger(policy.maximumFeeMinor) &&
    policy.maximumFeeMinor >= 0 &&
    (policy.maximumFeeMinor === 0 ||
      policy.maximumFeeMinor >= policy.minimumFeeMinor) &&
    Number.isInteger(policy.minimumWithdrawalMinor) &&
    policy.minimumWithdrawalMinor > 0 &&
    policy.transferChargePolicy === "absorbed_by_platform" &&
    !Number.isNaN(Date.parse(policy.effectiveAt))
  );
}

function hydrateRunnerProfile(
  profile?: RunnerProfile,
  fallbackPolicy = initialBuyerDemoState.runnerPayoutFeePolicy,
): RunnerProfile {
  const fallback = initialBuyerDemoState.runnerProfile;
  if (!profile) return structuredClone(fallback);
  return {
    ...fallback,
    ...profile,
    kyc: { ...fallback.kyc, ...profile.kyc },
    notifications: { ...fallback.notifications, ...profile.notifications },
    security: { ...fallback.security, ...profile.security },
    work: { ...fallback.work, ...profile.work },
    payout: { ...fallback.payout, ...profile.payout },
    wallet: {
      ...fallback.wallet,
      ...profile.wallet,
      payouts:
        profile.wallet?.payouts.map((payout) => {
          const grossAmountMinor =
            payout.grossAmountMinor ?? payout.amountMinor;
          const breakdown = calculateRunnerPayoutBreakdown(
            grossAmountMinor,
            fallbackPolicy,
          );
          return {
            ...payout,
            amountMinor: grossAmountMinor,
            grossAmountMinor,
            platformFeeMinor:
              payout.platformFeeMinor ?? breakdown.platformFeeMinor,
            otherChargesMinor:
              payout.otherChargesMinor ?? breakdown.otherChargesMinor,
            netAmountMinor: payout.netAmountMinor ?? breakdown.netAmountMinor,
            feePolicySnapshot:
              payout.feePolicySnapshot ?? {
                policyId: fallbackPolicy.id,
                policyVersion: fallbackPolicy.version,
                effectiveAt: fallbackPolicy.effectiveAt,
                enabled: fallbackPolicy.enabled,
                percentageBasisPoints: fallbackPolicy.percentageBasisPoints,
                minimumFeeMinor: fallbackPolicy.minimumFeeMinor,
                maximumFeeMinor: fallbackPolicy.maximumFeeMinor,
                transferChargePolicy: fallbackPolicy.transferChargePolicy,
              },
            status:
              (payout.status as string) === "completed"
                ? "paid"
                : payout.status,
            statusUpdatedAt: payout.statusUpdatedAt ?? payout.requestedAt,
          };
        }) ?? fallback.wallet.payouts,
    },
  };
}

export function buyerDemoReducer(
  state: BuyerDemoState,
  action: BuyerDemoAction,
): BuyerDemoState {
  switch (action.type) {
    case "HYDRATE":
      return action.state.version === 1
        ? {
            ...action.state,
            runnerPayoutFeePolicy:
              action.state.runnerPayoutFeePolicy ??
              structuredClone(initialBuyerDemoState.runnerPayoutFeePolicy),
            runnerPayoutFeePolicyHistory:
              action.state.runnerPayoutFeePolicyHistory ??
              structuredClone(initialBuyerDemoState.runnerPayoutFeePolicyHistory),
            runnerProfile: hydrateRunnerProfile(
              action.state.runnerProfile,
              action.state.runnerPayoutFeePolicy ??
                initialBuyerDemoState.runnerPayoutFeePolicy,
            ),
          }
        : state;
    case "SIGN_IN":
      return { ...state, isSignedIn: true };
    case "SIGN_OUT":
      return structuredClone(initialBuyerState);
    case "ADD_CART_ITEM": {
      const sameVendor =
        !state.cart.length || state.cart[0].vendorId === action.item.vendorId;
      const baseCart = sameVendor ? state.cart : [];
      const existing = baseCart.find((item) => item.id === action.item.id);
      return {
        ...state,
        cart: existing
          ? baseCart.map((item) =>
              item.id === action.item.id
                ? { ...item, quantity: item.quantity + action.item.quantity }
                : item,
            )
          : [...baseCart, action.item],
      };
    }
    case "SET_CART_QUANTITY":
      return {
        ...state,
        cart: state.cart
          .map((item) =>
            item.id === action.itemId
              ? { ...item, quantity: Math.max(0, action.quantity) }
              : item,
          )
          .filter((item) => item.quantity > 0),
      };
    case "CLEAR_CART":
      return { ...state, cart: [] };
    case "CREATE_ORDER": {
      const checkoutMode = action.input.checkoutMode ?? "manual";
      const isExpress = checkoutMode === "express";
      const isPickup = action.input.fulfillment === "pickup";
      const lifecycleStage =
        action.input.lifecycleStage ??
        (isExpress ? ("payment_confirmed" as const) : ("request_submitted" as const));
      const paymentStatus =
        action.input.paymentStatus ??
        (isExpress ? ("confirmed" as const) : ("not_required" as const));
      const stage =
        isExpress
          ? "Payment confirmed"
          : action.input.scheduledWindow
            ? "Window requested"
            : "Awaiting confirmation";
      const nextStep =
        isExpress
          ? isPickup
            ? "The kitchen is preparing your order for collection."
            : "The kitchen is preparing your order. QuickErrand will match a runner near readiness."
          : action.input.scheduledWindow
            ? "Capacity will be rechecked before near-time dispatch."
            : "The provider must confirm availability and final pricing.";

      const order = {
        id: action.input.id,
        service: action.input.service,
        title: action.input.title,
        vendor: action.input.vendor,
        placedAt: action.input.occurredAt,
        status: action.input.scheduledWindow ? "scheduled" : "active",
        stage,
        nextStep,
        totalMinor: action.input.totalMinor,
        checkoutMode,
        scheduledWindow: action.input.scheduledWindow,
        lifecycleStage,
        lifecycleHistory: [
          {
            stage: lifecycleStage,
            occurredAt: action.input.occurredAt,
            label: isExpress ? "Payment confirmed" : "Request submitted",
          },
        ],
        paymentStatus,
        fulfillment: action.input.fulfillment,
        items: action.input.items,
        deliveryAddress: action.input.deliveryAddress,
        deliveryInstructions: action.input.deliveryInstructions,
        runnerPreference: action.input.runnerPreference,
        urgent: action.input.urgent,
        subtotalMinor: action.input.subtotalMinor,
        deliveryFeeMinor: action.input.deliveryFeeMinor,
        serviceFeeMinor: action.input.serviceFeeMinor,
        urgencyFeeMinor: action.input.urgencyFeeMinor,
        tipMinor: action.input.tipMinor,
        vendorConversationId: action.input.vendorConversationId,
      } satisfies BuyerDemoState["orders"][number];
      return {
        ...state,
        cart: action.clearCart ? [] : state.cart,
        orders: [order, ...state.orders],
        walletActivities:
          action.input.recordPaymentActivity === false
            ? state.walletActivities
            : [
                {
                  id: `payment-${order.id}`,
                  kind: "payment",
                  label: "Demo authorization only",
                  orderId: order.id,
                  amountMinor: -order.totalMinor,
                  status: "pending",
                  occurredAt: action.input.occurredAt,
                },
                ...state.walletActivities,
              ],
      };
    }
    case "CANCEL_ORDER": {
      const target = state.orders.find((order) => order.id === action.orderId);
      if (
        !target ||
        target.status === "cancelled" ||
        target.status === "completed" ||
        [
          "preparing",
          "runner_assignment",
          "pickup_delivery",
          "ready_for_pickup",
          "delivered",
        ].includes(target.lifecycleStage ?? "")
      )
        return state;
      const hasPaymentActivity = state.walletActivities.some(
        (activity) =>
          activity.orderId === action.orderId && activity.kind === "payment",
      );
      return {
        ...state,
        orders: state.orders.map((order) =>
          order.id === action.orderId
            ? {
                ...order,
                status: "cancelled",
                lifecycleStage: "cancelled" as const,
                lifecycleHistory: [
                  ...(order.lifecycleHistory ?? []),
                  {
                    stage: "cancelled" as const,
                    occurredAt: action.occurredAt,
                  },
                ],
                stage: "Cancellation requested",
                nextStep: hasPaymentActivity
                  ? "The original-method refund is shown as processing."
                  : "No payment was recorded, so no refund is needed.",
                refundStatus: hasPaymentActivity ? "processing" : undefined,
              }
            : order,
        ),
        walletActivities: hasPaymentActivity
          ? [
              {
                id: `refund-${action.orderId}`,
                kind: "refund",
                label: "Original-method refund",
                orderId: action.orderId,
                amountMinor: target.totalMinor,
                status: "pending",
                occurredAt: action.occurredAt,
              },
              ...state.walletActivities,
            ]
          : state.walletActivities,
      };
    }
    case "APPROVE_ORDER_PRICE":
      return {
        ...state,
        orders: state.orders.map((order) =>
          order.id === action.orderId &&
          order.priceRevision?.status === "pending"
            ? {
                ...order,
                totalMinor: order.priceRevision.revisedTotalMinor,
                finalPriceMinor: order.priceRevision.revisedTotalMinor,
                priceRevision: { ...order.priceRevision, status: "approved" },
                paymentStatus: "required" as const,
                lifecycleStage: "payment_required" as const,
                stage: "Payment required",
                nextStep: "Review the approved total and complete payment.",
              }
            : order,
        ),
      };
    case "PAY_ORDER": {
      const target = state.orders.find((order) => order.id === action.orderId);
      if (
        !target ||
        !["payment_required", "payment_failed"].includes(
          target.lifecycleStage ?? "",
        ) ||
        target.priceRevision?.status === "pending" ||
        target.paymentStatus === "confirmed"
      )
        return state;
      if (target.service === "package" && !target.runner) return state;
      const amount = target.finalPriceMinor ?? target.totalMinor;
      return {
        ...state,
        orders: state.orders.map((order) =>
          order.id === action.orderId
            ? {
                ...order,
                totalMinor: amount,
                finalPriceMinor: amount,
                paymentStatus: "confirmed" as const,
                lifecycleStage:
                  order.service === "package"
                    ? ("ready_for_pickup" as const)
                    : ("preparing" as const),
                failureReason: undefined,
                lifecycleHistory: [
                  ...(order.lifecycleHistory ?? []),
                  {
                    stage: "payment_confirmed" as const,
                    occurredAt: action.occurredAt,
                  },
                  {
                    stage:
                      order.service === "package"
                        ? ("ready_for_pickup" as const)
                        : ("preparing" as const),
                    occurredAt: action.occurredAt,
                  },
                ],
                stage:
                  order.service === "package"
                    ? "Runner heading to pickup"
                    : "Preparing order",
                nextStep:
                  order.service === "package"
                    ? `${order.runner?.name ?? "The accepted runner"} can now proceed to the pickup point.`
                    : order.fulfillment === "pickup"
                      ? "The provider is preparing your order for collection."
                      : "The provider is preparing your order. QuickErrand will match a runner near readiness.",
              }
            : order,
        ),
        walletActivities: state.walletActivities.some(
          (activity) =>
            activity.orderId === action.orderId && activity.kind === "payment",
        )
          ? state.walletActivities
          : [
              {
                id: `payment-${action.orderId}`,
                kind: "payment" as const,
                label: "Order payment",
                orderId: action.orderId,
                amountMinor: -amount,
                status: "completed" as const,
                occurredAt: action.occurredAt,
              },
              ...state.walletActivities,
            ],
      };
    }
    case "APPROVE_QUOTE":
      return {
        ...buyerDemoReducer(state, {
          type: "ADD_CART_ITEM",
          item: action.cartItem,
        }),
        conversations: state.conversations.map((conversation) =>
          conversation.id === action.conversationId && conversation.quote
            ? {
                ...conversation,
                quote: { ...conversation.quote, status: "approved" },
              }
            : conversation,
        ),
      };
    case "ENSURE_CONVERSATION": {
      const exists = state.conversations.some((c) => c.id === action.conversation.id);
      if (exists) {
        return state;
      }
      return {
        ...state,
        conversations: [action.conversation, ...state.conversations],
      };
    }
    case "SYNC_CONVERSATION_MESSAGES": {
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? {
                ...c,
                messages: action.messages,
                quote: action.quote !== undefined ? action.quote : c.quote,
              }
            : c,
        ),
      };
    }
    case "SEND_MESSAGE": {
      const exists = state.conversations.some(
        (conversation) => conversation.id === action.conversationId,
      );
      if (!exists) {
        const isRunner = action.conversationId.startsWith("runner-");
        const newConversation: Conversation = {
          id: action.conversationId,
          type: isRunner ? "runner" : "vendor",
          title: isRunner ? "Assigned Runner" : "Store Partner",
          subtitle: "Direct Order Communication",
          unread: false,
          messages: [action.message],
        };
        return {
          ...state,
          conversations: [newConversation, ...state.conversations],
        };
      }
      return {
        ...state,
        conversations: state.conversations.map((conversation) =>
          conversation.id === action.conversationId
            ? {
                ...conversation,
                unread: false,
                messages: [...conversation.messages, action.message],
              }
            : conversation,
        ),
      };
    }
    case "UPDATE_PROFILE":
      return { ...state, profile: { ...state.profile, ...action.profile } };
    case "SUBMIT_RUNNER_APPLICATION":
      return {
        ...state,
        profile: {
          ...state.profile,
          isRunner: false,
          runnerApplication: {
            ...action.application,
            status: "submitted",
            submittedAt: action.submittedAt,
          },
        },
        runnerProfile: {
          ...state.runnerProfile,
          firstName: state.profile.firstName,
          lastName: state.profile.lastName,
          email: state.profile.email,
          phone: state.profile.phone,
          campus: state.profile.campus,
          avatar: action.application.profilePhoto,
          kyc: {
            ...state.runnerProfile.kyc,
            status: "pending",
            studentId: action.application.studentId,
            rejectionReason: undefined,
          },
          work: {
            ...state.runnerProfile.work,
            transport: action.application.transport,
            services: action.application.services,
            gasStatus: action.application.gasOptIn ? "pending" : "not_qualified",
          },
        },
      };
    case "REVIEW_RUNNER_APPLICATION": {
      const application = state.profile.runnerApplication;
      if (!application) return state;
      const approved = action.status === "approved";
      return {
        ...state,
        profile: {
          ...state.profile,
          isRunner: approved,
          runnerApplication: {
            ...application,
            status: action.status,
            reviewNote: action.reviewNote,
          },
        },
        runnerProfile: {
          ...state.runnerProfile,
          kyc: {
            ...state.runnerProfile.kyc,
            status: approved ? "verified" : action.status === "rejected" ? "rejected" : "pending",
            rejectionReason: action.status === "changes_requested" || action.status === "rejected" ? action.reviewNote : undefined,
          },
          work: {
            ...state.runnerProfile.work,
            gasStatus: approved && application.gasOptIn ? "pending" : state.runnerProfile.work.gasStatus,
          },
        },
      };
    }
    case "UPDATE_RUNNER_PROFILE":
      return {
        ...state,
        runnerProfile: { ...state.runnerProfile, ...action.profile },
      };
    case "UPDATE_RUNNER_NOTIFICATIONS":
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          notifications: action.notifications,
        },
      };
    case "UPDATE_RUNNER_SECURITY":
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          security: { ...state.runnerProfile.security, ...action.security },
        },
      };
    case "TERMINATE_RUNNER_SESSIONS":
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          security: { ...state.runnerProfile.security, otherSessions: 0 },
        },
      };
    case "REQUEST_RUNNER_KYC_REVIEW":
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          kyc: {
            ...state.runnerProfile.kyc,
            studentId: action.studentId,
            status: "pending",
          },
        },
      };
    case "UPDATE_RUNNER_WORK": {
      const services = action.work.services?.filter(
        (service): service is RunnerService =>
          service !== ("gas" as RunnerService),
      );
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          work: {
            ...state.runnerProfile.work,
            ...action.work,
            ...(services ? { services } : {}),
          },
        },
      };
    }
    case "REQUEST_GAS_ELIGIBILITY":
      return state.runnerProfile.work.gasStatus === "approved"
        ? state
        : {
            ...state,
            runnerProfile: {
              ...state.runnerProfile,
              work: { ...state.runnerProfile.work, gasStatus: "pending" },
            },
          };
    case "UPDATE_RUNNER_PAYOUT":
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          payout: {
            ...state.runnerProfile.payout,
            ...action.payout,
            status: "pending",
          },
        },
      };
    case "VERIFY_RUNNER_PAYOUT":
      return state.runnerProfile.payout.status === "verified"
        ? state
        : {
            ...state,
            runnerProfile: {
              ...state.runnerProfile,
              payout: { ...state.runnerProfile.payout, status: "verified" },
            },
          };
    case "REQUEST_RUNNER_PAYOUT": {
      const amount = Math.floor(action.amountMinor);
      const policy = policyEffectiveAt(
        state.runnerPayoutFeePolicy,
        state.runnerPayoutFeePolicyHistory,
        action.requestedAt,
      );
      const hasActivePayout = state.runnerProfile.wallet.payouts.some(
        (payout) =>
          payout.status === "pending" || payout.status === "processing",
      );
      const breakdown = calculateRunnerPayoutBreakdown(amount, policy);
      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount < policy.minimumWithdrawalMinor ||
        amount > state.runnerProfile.wallet.availableMinor ||
        state.runnerProfile.payout.status !== "verified" ||
        hasActivePayout ||
        state.runnerProfile.wallet.payouts.some(
          (payout) => payout.id === action.id,
        ) ||
        breakdown.netAmountMinor <= 0
      ) {
        return state;
      }
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          wallet: {
            ...state.runnerProfile.wallet,
            availableMinor: state.runnerProfile.wallet.availableMinor - amount,
            payouts: [
              {
                id: action.id,
                amountMinor: amount,
                grossAmountMinor: breakdown.grossAmountMinor,
                platformFeeMinor: breakdown.platformFeeMinor,
                otherChargesMinor: breakdown.otherChargesMinor,
                netAmountMinor: breakdown.netAmountMinor,
                feePolicySnapshot: {
                  policyId: policy.id,
                  policyVersion: policy.version,
                  effectiveAt: policy.effectiveAt,
                  enabled: policy.enabled,
                  percentageBasisPoints: policy.percentageBasisPoints,
                  minimumFeeMinor: policy.minimumFeeMinor,
                  maximumFeeMinor: policy.maximumFeeMinor,
                  transferChargePolicy: policy.transferChargePolicy,
                },
                status: "pending",
                requestedAt: action.requestedAt,
                statusUpdatedAt: action.requestedAt,
              },
              ...state.runnerProfile.wallet.payouts,
            ],
          },
        },
      };
    }
    case "SET_RUNNER_PAYOUT_STATUS": {
      const payout = state.runnerProfile.wallet.payouts.find(
        (item) => item.id === action.payoutId,
      );
      if (!payout || payout.status === action.status) return state;
      const validTransition =
        (payout.status === "pending" &&
          (action.status === "processing" || action.status === "failed")) ||
        (payout.status === "processing" &&
          (action.status === "paid" ||
            action.status === "failed" ||
            action.status === "reversed")) ||
        (payout.status === "paid" && action.status === "reversed");
      if (!validTransition) return state;
      const restoresGross =
        action.status === "failed" || action.status === "reversed";
      return {
        ...state,
        runnerProfile: {
          ...state.runnerProfile,
          wallet: {
            ...state.runnerProfile.wallet,
            availableMinor: restoresGross
              ? state.runnerProfile.wallet.availableMinor +
                payout.grossAmountMinor
              : state.runnerProfile.wallet.availableMinor,
            payouts: state.runnerProfile.wallet.payouts.map((item) =>
              item.id === action.payoutId
                ? {
                    ...item,
                    status: action.status,
                    statusUpdatedAt: action.occurredAt,
                    ...(restoresGross ? { restoredAt: action.occurredAt } : {}),
                  }
                : item,
            ),
          },
        },
      };
    }
    case "UPDATE_RUNNER_PAYOUT_FEE_POLICY":
      if (!isValidRunnerPayoutFeePolicy(action.policy)) return state;
      {
        const history = [
          {
            policy: structuredClone(action.policy),
            changedAt: action.changedAt,
          },
          ...state.runnerPayoutFeePolicyHistory,
        ];
        const activePolicy = policyEffectiveAt(
          state.runnerPayoutFeePolicy,
          history,
          action.changedAt,
        );
      return {
        ...state,
        runnerPayoutFeePolicy: structuredClone(activePolicy),
        runnerPayoutFeePolicyHistory: history,
      };
      }
    case "ADD_PLACE":
      return {
        ...state,
        profile: {
          ...state.profile,
          places: [...state.profile.places, action.place],
        },
      };
    case "UPDATE_PLACE":
      return {
        ...state,
        profile: {
          ...state.profile,
          places: state.profile.places.map((place) =>
            place.id === action.place.id ? action.place : place,
          ),
        },
      };
    case "REMOVE_PLACE":
      return {
        ...state,
        profile: {
          ...state.profile,
          places: state.profile.places.filter(
            (place) => place.id !== action.placeId,
          ),
        },
      };
    case "SET_DEFAULT_PLACE":
      return {
        ...state,
        profile: {
          ...state.profile,
          places: state.profile.places.map((place) => ({
            ...place,
            isDefault: place.id === action.placeId,
          })),
        },
      };
    case "RESET_DEMO":
      return structuredClone(initialBuyerState);
    default:
      return state;
  }
}
