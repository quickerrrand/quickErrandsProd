import { ConflictException } from "@nestjs/common";
import { OrderStatus } from "./entities/order.entity";

/**
 * Single source of truth for who may move an order between statuses.
 * Every status write (vendor, buyer, payment settlement, dispatch, sweepers, admin)
 * must call assertTransition first, while holding a row lock on the order.
 */
export type OrderActor = "BUYER" | "VENDOR" | "PAYMENT" | "DISPATCH" | "SYSTEM" | "ADMIN";

export interface TransitionContext {
  /** "PICKUP" orders are collected by the buyer, so no runner/dispatch step exists. */
  fulfillmentMode?: string;
}

type Table = Partial<Record<OrderStatus, OrderStatus[]>>;
const S = OrderStatus;

const PRE_PAYMENT: OrderStatus[] = [
  S.SUBMITTED,
  S.AWAITING_VENDOR_CONFIRMATION,
  S.PRICE_REVISION_REQUESTED,
  S.PAYMENT_REQUIRED,
  S.AWAITING_PAYMENT,
];

const RULES: Record<OrderActor, Table> = {
  BUYER: {
    ...Object.fromEntries(PRE_PAYMENT.map((s) => [s, [S.CANCELLED]])),
    [S.PRICE_REVISION_REQUESTED]: [S.AWAITING_PAYMENT, S.CANCELLED],
  },
  VENDOR: {
    [S.AWAITING_VENDOR_CONFIRMATION]: [S.PAYMENT_REQUIRED, S.PRICE_REVISION_REQUESTED, S.REJECTED],
    [S.CONFIRMED]: [S.PREPARING, S.PACKING, S.READY_FOR_PICKUP, S.CANCELLED],
    [S.PREPARING]: [S.PACKING, S.READY_FOR_PICKUP, S.CANCELLED],
    [S.PACKING]: [S.READY_FOR_PICKUP, S.CANCELLED],
  },
  // Only verified provider evidence moves an order into a paid state.
  PAYMENT: {
    [S.PAYMENT_REQUIRED]: [S.CONFIRMED],
    [S.AWAITING_PAYMENT]: [S.CONFIRMED],
  },
  // Only dispatch (claim + PIN verification) moves runner/delivery states.
  DISPATCH: {
    [S.READY_FOR_PICKUP]: [S.RUNNER_ASSIGNED],
    [S.RUNNER_ASSIGNED]: [S.IN_TRANSIT, S.READY_FOR_PICKUP],
    [S.IN_TRANSIT]: [S.DELIVERED],
  },
  SYSTEM: {
    ...Object.fromEntries(PRE_PAYMENT.map((s) => [s, [S.EXPIRED]])),
    // Task orders (send package / custom errand) have no vendor prep step: once paid they are ready for a runner.
    // Callers must only use this for orders without a vendor.
    [S.CONFIRMED]: [S.READY_FOR_PICKUP],
  },
  ADMIN: Object.fromEntries(
    Object.values(S)
      .filter((s) => ![S.DELIVERED, S.CANCELLED, S.REJECTED, S.EXPIRED].includes(s))
      .map((s) => [s, [S.CANCELLED]]),
  ),
};

/** Pickup orders: the vendor hands over at the counter after verifying the buyer's PIN. */
const PICKUP_EXTRA: Table = { [S.READY_FOR_PICKUP]: [S.DELIVERED] };

export function canTransition(
  actor: OrderActor,
  from: OrderStatus,
  to: OrderStatus,
  ctx: TransitionContext = {},
): boolean {
  if ((RULES[actor][from] ?? []).includes(to)) return true;
  return actor === "DISPATCH" && ctx.fulfillmentMode === "PICKUP" && (PICKUP_EXTRA[from] ?? []).includes(to);
}

export class IllegalTransitionError extends Error {
  constructor(actor: OrderActor, from: OrderStatus, to: OrderStatus) {
    super(`${actor} cannot move an order from ${from} to ${to}`);
  }
}

export function assertTransition(
  actor: OrderActor,
  from: OrderStatus,
  to: OrderStatus,
  ctx?: TransitionContext,
): void {
  if (!canTransition(actor, from, to, ctx)) throw new IllegalTransitionError(actor, from, to);
}

export const PAYABLE_STATUSES: readonly OrderStatus[] = [S.PAYMENT_REQUIRED, S.AWAITING_PAYMENT];
export const TERMINAL_STATUSES: readonly OrderStatus[] = [S.DELIVERED, S.CANCELLED, S.REJECTED, S.EXPIRED];

/**
 * Asserts and applies a transition on an order row the caller has locked (pessimistic_write).
 * Illegal transitions surface as HTTP 409 instead of a 500.
 */
export function applyTransition(
  actor: OrderActor,
  order: { status: OrderStatus; fulfillmentMode?: string },
  to: OrderStatus,
): void {
  try {
    assertTransition(actor, order.status, to, { fulfillmentMode: order.fulfillmentMode });
  } catch (err) {
    if (err instanceof IllegalTransitionError) throw new ConflictException(err.message);
    throw err;
  }
  order.status = to;
}
