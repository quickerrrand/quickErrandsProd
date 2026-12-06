import type {
  BuyerService,
  DemoOrder,
  OrderLifecycleStage,
} from "@/lib/buyer/types";

export type LifecycleVisualState = "completed" | "current" | "upcoming";

export interface LifecycleStep {
  id: string;
  label: string;
  description: string;
  state: LifecycleVisualState;
  occurredAt?: string;
}

const TERMINAL_STAGES: OrderLifecycleStage[] = [
  "rejected",
  "payment_failed",
  "runner_unavailable",
  "cancelled",
];

function vendorLabel(order: DemoOrder) {
  if (order.service === "food") return "Kitchen confirmation";
  if (order.service === "pharmacy") return "Pharmacy confirmation";
  if (order.service === "gas") return "Gas station confirmation";
  return "Store confirmation";
}

function vendorNoun(order: DemoOrder) {
  if (order.service === "food") return "kitchen";
  if (order.service === "pharmacy") return "pharmacy";
  if (order.service === "gas") return "gas station";
  return "store";
}

export function inferLifecycleStage(order: DemoOrder): OrderLifecycleStage {
  if (order.lifecycleStage) return order.lifecycleStage;
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "completed") return "delivered";
  const stage = order.stage.toLowerCase();
  if (stage.includes("reject")) return "rejected";
  if (stage.includes("payment failed")) return "payment_failed";
  if (stage.includes("payment confirmed")) return "payment_confirmed";
  if (stage.includes("payment")) return "payment_required";
  if (stage.includes("prepar") || stage.includes("packing")) return "preparing";
  if (stage.includes("runner assigned") || stage.includes("runner matching")) return "runner_assignment";
  if (stage.includes("on the way") || stage.includes("pickup verified") || stage.includes("in transit"))
    return "pickup_delivery";
  if (stage.includes("ready for collection") || stage.includes("ready for pickup"))
    return "ready_for_pickup";
  if (stage.includes("confirm")) return "vendor_confirmation";
  return "request_submitted";
}

function expressDeliveryStages(order: DemoOrder) {
  const noun = vendorNoun(order);
  return [
    {
      id: "payment_confirmed",
      label: "Payment confirmed",
      description: "Payment verified and order automatically accepted.",
    },
    {
      id: "preparing",
      label: order.service === "grocery" ? "Packing order" : "Preparing order",
      description: `${order.vendor ?? `The ${noun}`} has begun preparing your order.`,
    },
    {
      id: "runner_assignment",
      label: "Runner assignment",
      description: "QuickErrand coordinates runner matching near pickup readiness.",
    },
    {
      id: "pickup_delivery",
      label: "Pickup & delivery",
      description: "Your runner collects the order and delivers it to you.",
    },
    {
      id: "delivered",
      label: "Delivered",
      description: "Order successfully completed.",
    },
  ];
}

function expressPickupStages(order: DemoOrder) {
  const noun = vendorNoun(order);
  return [
    {
      id: "payment_confirmed",
      label: "Payment confirmed",
      description: "Payment verified and order automatically accepted.",
    },
    {
      id: "preparing",
      label: order.service === "grocery" ? "Packing order" : "Preparing order",
      description: `${order.vendor ?? `The ${noun}`} has begun preparing your order.`,
    },
    {
      id: "ready_for_pickup",
      label: "Ready for collection",
      description: "Collect your order from the confirmed pickup point.",
    },
    {
      id: "delivered",
      label: "Collected",
      description: "Pickup successfully completed.",
    },
  ];
}

function manualDeliveryStages(order: DemoOrder) {
  const noun = vendorNoun(order);
  return [
    {
      id: "request_submitted",
      label: "Request submitted",
      description: "QuickErrand received your order request.",
    },
    {
      id: "vendor_confirmation",
      label: vendorLabel(order),
      description: `Waiting for the ${noun} to confirm availability and final price.`,
    },
    {
      id: "payment",
      label: "Payment",
      description: "Available after the confirmed total is ready.",
    },
    {
      id: "preparing",
      label: order.service === "grocery" ? "Packing order" : "Preparing order",
      description: `${order.vendor ?? `The ${noun}`} prepares your order after payment.`,
    },
    {
      id: "runner_assignment",
      label: "Runner assignment",
      description: "QuickErrand matches an eligible runner near readiness.",
    },
    {
      id: "pickup_delivery",
      label: "Pickup & delivery",
      description: "Your runner collects the order and delivers it to you.",
    },
    {
      id: "delivered",
      label: "Delivered",
      description: "Order successfully completed.",
    },
  ];
}

function manualPickupStages(order: DemoOrder) {
  const noun = vendorNoun(order);
  return [
    {
      id: "request_submitted",
      label: "Request submitted",
      description: "QuickErrand received your order request.",
    },
    {
      id: "vendor_confirmation",
      label: vendorLabel(order),
      description: `Waiting for the ${noun} to confirm availability and final price.`,
    },
    {
      id: "payment",
      label: "Payment",
      description: "Available after the confirmed total is ready.",
    },
    {
      id: "preparing",
      label: order.service === "grocery" ? "Packing order" : "Preparing order",
      description: "Your order is prepared after payment.",
    },
    {
      id: "ready_for_pickup",
      label: "Ready for collection",
      description: "Collect your order from the confirmed pickup point.",
    },
    {
      id: "delivered",
      label: "Collected",
      description: "Pickup successfully completed.",
    },
  ];
}

const serviceStages: Record<
  Exclude<BuyerService, "food" | "grocery" | "pharmacy">,
  Array<{ id: string; label: string; description: string }>
> = {
  package: [
    {
      id: "request_submitted",
      label: "Request submitted",
      description:
        "Package request received for safety and eligibility checks.",
    },
    {
      id: "vendor_confirmation",
      label: "Safety validation",
      description:
        "Package contents, size and route are checked before matching.",
    },
    {
      id: "runner_assignment",
      label: "Runner accepted",
      description:
        "An eligible, available runner has accepted the delivery request.",
    },
    {
      id: "payment",
      label: "Final fee & payment",
      description:
        "Confirm the final platform fee and complete payment before collection.",
    },
    {
      id: "ready_for_pickup",
      label: "Package pickup",
      description:
        "Payment is confirmed and the accepted runner verifies collection with the sender.",
    },
    {
      id: "pickup_delivery",
      label: "In transit",
      description: "The package is on the way to the recipient.",
    },
    {
      id: "delivered",
      label: "Recipient handover",
      description:
        "Delivery is completed after recipient PIN or approved proof verification.",
    },
  ],
  errand: [
    {
      id: "request_submitted",
      label: "Request submitted",
      description: "Errand request received.",
    },
    {
      id: "vendor_confirmation",
      label: "Safety review",
      description: "The task is checked against the permitted-task policy.",
    },
    {
      id: "payment",
      label: "Payment",
      description: "Complete the confirmed service fee.",
    },
    {
      id: "runner_assignment",
      label: "Runner assignment",
      description: "QuickErrand finds an eligible runner.",
    },
    {
      id: "pickup_delivery",
      label: "Task in progress",
      description: "Your runner completes the approved task.",
    },
    {
      id: "delivered",
      label: "Proof submitted",
      description: "The errand is verified as complete.",
    },
  ],
  gas: [
    {
      id: "request_submitted",
      label: "Request submitted",
      description: "Gas refill request received.",
    },
    {
      id: "vendor_confirmation",
      label: "Safety validation",
      description: "Cylinder and service eligibility are checked.",
    },
    {
      id: "payment",
      label: "Payment",
      description: "Complete the confirmed refill and service total.",
    },
    {
      id: "runner_assignment",
      label: "Specialist assignment",
      description: "QuickErrand finds a gas-qualified runner.",
    },
    {
      id: "pickup_delivery",
      label: "Refill in progress",
      description: "The cylinder is collected, refilled and returned safely.",
    },
    {
      id: "delivered",
      label: "Cylinder returned",
      description: "Safe return is verified.",
    },
  ],
};

function normalizedStageId(
  stage: OrderLifecycleStage,
  isExpress: boolean,
  isPickup: boolean = false,
) {
  // For delivery orders, vendor marking "ready_for_pickup" means kitchen preparation
  // is finished and the order is awaiting runner pickup / assignment.
  if (!isPickup && stage === "ready_for_pickup") {
    return "runner_assignment";
  }
  if (isExpress) {
    if (stage === "payment_required" || stage === "payment_confirmed")
      return "payment_confirmed";
    return stage;
  }
  if (
    stage === "payment_required" ||
    stage === "payment_confirmed" ||
    stage === "payment_failed"
  )
    return "payment";
  return stage;
}

export function deriveOrderLifecycle(order: DemoOrder): LifecycleStep[] {
  const stage = inferLifecycleStage(order);
  const isExpress = order.checkoutMode === "express";
  const isPickup = order.fulfillment === "pickup";

  let base: Array<{ id: string; label: string; description: string }>;
  if (
    order.service === "food" ||
    order.service === "grocery" ||
    order.service === "pharmacy"
  ) {
    if (isExpress) {
      base = isPickup ? expressPickupStages(order) : expressDeliveryStages(order);
    } else {
      base = isPickup ? manualPickupStages(order) : manualDeliveryStages(order);
    }
  } else {
    base = serviceStages[order.service];
  }

  const currentId = normalizedStageId(stage, isExpress, isPickup);
  const currentIndex = base.findIndex((item) => item.id === currentId);
  const terminal = TERMINAL_STAGES.includes(stage);

  return base.map((item, index) => {
    const event = order.lifecycleHistory?.find(
      (entry) => normalizedStageId(entry.stage, isExpress, isPickup) === item.id,
    );
    let state: LifecycleVisualState = "upcoming";

    if (event || (!terminal && currentIndex >= 0 && index < currentIndex)) {
      state = "completed";
    }

    if (!terminal && item.id === currentId) {
      if (isExpress && stage === "payment_confirmed" && item.id === "payment_confirmed") {
        state = "completed";
      } else if (stage === "delivered" || order.status === "completed") {
        state = "completed";
      } else {
        state = "current";
      }
    }

    // In Express orders, if the current stage is payment_confirmed, the preparing step is currently active
    if (!terminal && isExpress && stage === "payment_confirmed" && item.id === "preparing") {
      state = "current";
    }

    // After verified payment, Payment Confirmed is completed
    if (stage === "payment_confirmed" && item.id === "payment_confirmed") {
      state = "completed";
    }
    if (stage === "payment_confirmed" && item.id === "payment") {
      state = "completed";
    }

    // When order is delivered or completed, all steps are completed
    if (stage === "delivered" || order.status === "completed") {
      state = "completed";
    }

    const isRunnerAssignment = item.id === "runner_assignment";
    const runnerName = order.runner?.name;

    return {
      ...item,
      label:
        isRunnerAssignment && runnerName
          ? "Runner assigned"
          : item.id === "payment" && order.paymentStatus === "confirmed"
            ? "Payment confirmed"
            : item.label,
      description:
        isRunnerAssignment && runnerName
          ? `${runnerName} accepted your order and is heading to the pickup counter.`
          : item.id === "payment" && stage === "payment_required"
            ? "Review the confirmed total and complete payment."
            : item.description,
      state,
      occurredAt: event?.occurredAt,
    };
  });
}

export function canCancelOrder(order: DemoOrder) {
  const stage = inferLifecycleStage(order);
  return [
    "request_submitted",
    "vendor_confirmation",
    "payment_required",
    "payment_failed",
    "runner_unavailable",
  ].includes(stage);
}

export function canPayOrder(order: DemoOrder) {
  return (
    ["payment_required", "payment_failed"].includes(
      inferLifecycleStage(order),
    ) &&
    order.priceRevision?.status !== "pending" &&
    order.paymentStatus !== "confirmed"
  );
}

export function canContactRunner(order: DemoOrder) {
  const stage = inferLifecycleStage(order);
  return Boolean(
    order.fulfillment !== "pickup" &&
    order.runner &&
    ["runner_assignment", "pickup_delivery", "delivered"].includes(stage),
  );
}

export function currentOrderMessage(order: DemoOrder) {
  const stage = inferLifecycleStage(order);
  const name = order.vendor ?? "the provider";
  if (order.service === "package") {
    const runnerName = order.runner?.name ?? "An eligible runner";
    const packageMessages: Record<
      OrderLifecycleStage,
      {
        title: string;
        body: string;
        tone: "success" | "info" | "warning" | "danger";
      }
    > = {
      request_submitted: {
        title: "Package request submitted",
        body: "QuickErrand is checking the package details, route and safety requirements.",
        tone: "warning",
      },
      vendor_confirmation: {
        title: "Safety validation in progress",
        body: "Matching starts after the package and route are confirmed as eligible.",
        tone: "warning",
      },
      payment_required: {
        title: "Runner accepted — payment required",
        body: "Review the final platform fee and complete payment before package collection.",
        tone: "info",
      },
      payment_confirmed: {
        title: "Payment confirmed",
        body: `${runnerName} can now proceed to the pickup point.`,
        tone: "success",
      },
      preparing: {
        title: "Preparing for pickup",
        body: "Keep the sealed package ready for the accepted runner.",
        tone: "success",
      },
      runner_assignment: {
        title: "Runner accepted the request",
        body: `${runnerName} is eligible and has accepted, subject to final fee confirmation and payment.`,
        tone: "success",
      },
      pickup_delivery: {
        title: "Package in transit",
        body: "Pickup is verified and the runner is heading to the recipient.",
        tone: "success",
      },
      ready_for_pickup: {
        title: "Package ready for collection",
        body: "The sender can hand the package to the accepted runner.",
        tone: "success",
      },
      delivered: {
        title: "Recipient handover verified",
        body: "Delivery is complete after PIN or approved proof verification.",
        tone: "success",
      },
      rejected: {
        title: "Package request not accepted",
        body:
          order.failureReason ??
          "This package or route could not pass the safety check. You have not been charged.",
        tone: "danger",
      },
      payment_failed: {
        title: "Payment was not completed",
        body:
          order.failureReason ??
          "Try again before collection or choose another available payment method.",
        tone: "danger",
      },
      runner_unavailable: {
        title: "No eligible runner is available",
        body: "You can wait for capacity, adjust the schedule or cancel the request.",
        tone: "warning",
      },
      cancelled: {
        title: "Package request cancelled",
        body: order.nextStep || "This request is no longer active.",
        tone: "danger",
      },
    };
    return packageMessages[stage];
  }
  const isExpress = order.checkoutMode === "express";
  const isPickup = order.fulfillment === "pickup";

  const messages: Record<
    OrderLifecycleStage,
    {
      title: string;
      body: string;
      tone: "success" | "info" | "warning" | "danger";
    }
  > = {
    request_submitted: {
      title: "Your request has been submitted",
      body: `${name} will review availability and final pricing.`,
      tone: "warning",
    },
    vendor_confirmation: {
      title: "Confirmation in progress",
      body: `Waiting for ${name} to confirm your order.`,
      tone: "warning",
    },
    payment_required: {
      title: "Your order is confirmed",
      body: "Review the confirmed amount and complete payment to proceed.",
      tone: "info",
    },
    payment_confirmed: {
      title: "Payment confirmed",
      body: isExpress
        ? isPickup
          ? `Payment verified. ${name} will prepare your order for collection.`
          : `Payment verified. ${name} will prepare your order. QuickErrand will coordinate runner matching near readiness.`
        : `Payment is complete. ${name} can begin preparing your order.`,
      tone: "success",
    },
    preparing: {
      title: order.service === "grocery" ? "Your order is being packed" : "Your order is being prepared",
      body: isPickup
        ? `${name} is preparing your order for collection.`
        : "QuickErrand will coordinate runner matching near readiness.",
      tone: "success",
    },
    runner_assignment: {
      title: order.runner?.name
        ? `${order.runner.name} is on the way`
        : "A runner has been assigned",
      body: order.runner?.name
        ? `${order.runner.name} is heading to ${name} for pickup.`
        : "Your runner is heading to the pickup point.",
      tone: "success",
    },
    pickup_delivery: {
      title: "Your order is on the way",
      body: order.runner?.name
        ? `${order.runner.name} has collected your order and is heading to you.`
        : "Your runner has collected the order and is heading to you.",
      tone: "success",
    },
    ready_for_pickup: {
      title: isPickup ? "Ready for pickup" : "Order prepared — awaiting runner pickup",
      body: isPickup
        ? "Your order is ready at the confirmed pickup point."
        : order.runner?.name
          ? `${order.runner.name} is heading to ${name} to collect your order.`
          : `The kitchen has finished preparing your order. QuickErrand is matching a runner for pickup.`,
      tone: "success",
    },
    delivered: {
      title:
        order.fulfillment === "pickup" ? "Order collected" : "Order delivered",
      body: "Your order has been completed successfully.",
      tone: "success",
    },
    rejected: {
      title: "Request not accepted",
      body:
        order.failureReason ??
        "The provider could not fulfil this request. You have not been charged.",
      tone: "danger",
    },
    payment_failed: {
      title: "Payment was not completed",
      body:
        order.failureReason ??
        "Try again or choose another available payment method.",
      tone: "danger",
    },
    runner_unavailable: {
      title: "No eligible runner is available",
      body: "You can wait for capacity, switch to pickup where available, or cancel the request.",
      tone: "warning",
    },
    cancelled: {
      title: "Request cancelled",
      body: order.nextStep || "This request is no longer active.",
      tone: "danger",
    },
  };
  return messages[stage];
}
