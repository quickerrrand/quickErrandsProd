"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Bike,
  Check,
  Circle,
  CircleDot,
  CreditCard,
  KeyRound,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { BuyerPage } from "@/components/layout/buyer-page";
import { ErrorState, Skeleton } from "@/components/ui/async-states";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { OrderTrackingMap } from "@/components/maps/order-tracking-map";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import {
  canCancelOrder,
  canPayOrder,
  currentOrderMessage,
  deriveOrderLifecycle,
  inferLifecycleStage,
} from "@/features/account/order-lifecycle";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { orderApi, mapBackendOrderToDemoOrder } from "@/lib/api/order.api";
import { ApiError } from "@/lib/api/api-client";
import { paymentApi, type PaymentVerificationResponse } from "@/lib/api/payment.api";
import { useResource } from "@/hooks/use-resource";
import type { DemoOrder } from "@/lib/buyer/types";
import { isDemoMode } from "@/lib/demo-mode";

function actionErrorNotice(error: unknown, action: "cancel" | "update" | "pay") {
  if (error instanceof ApiError && error.status === 409) {
    return action === "cancel"
      ? "This request can no longer be cancelled."
      : "This request was updated elsewhere. Refresh and try again.";
  }
  return action === "cancel"
    ? "Couldn’t cancel this request. Try again."
    : action === "pay"
      ? "Couldn’t start payment. Try again."
      : "Couldn’t update this request. Try again.";
}

const PAYMENT_NOTICE: Record<PaymentVerificationResponse["status"], string> = {
  PAID: "Payment confirmed.",
  PENDING: "Payment pending — we’ll update this page when Paystack confirms it.",
  FAILED: "Payment was not completed. You can try again.",
  REFUND_PENDING: "A refund to your original payment method is being processed.",
  REFUNDED: "Refunded to your original payment method.",
};

export function OrderDetailScreen({ id }: { id: string }) {
  const router = useRouter();
  const { state, cancelOrder, approveOrderPrice } = useBuyerDemo();
  const [isPaying, setIsPaying] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [notice, setNotice] = useState<string>();
  const loadOrder = useCallback(async () => mapBackendOrderToDemoOrder(await orderApi.getOrder(id)), [id]);
  const live = useResource(isDemoMode ? null : loadOrder);
  // Fresh copy after an action, without flashing the loading skeleton.
  const [refreshed, setRefreshed] = useState<DemoOrder | null>(null);
  const fetchOrder = useCallback(async () => {
    try {
      setRefreshed(await loadOrder());
    } catch {
      // The loaded copy stays on screen; the next action or reload refreshes it.
    }
  }, [loadOrder]);
  const loadState = isDemoMode
    ? "ready"
    : live.loading
      ? "loading"
      : live.error
        ? live.error instanceof ApiError && (live.error.status === 404 || live.error.status === 403)
          ? "missing"
          : "error"
        : "ready";

  // Returning from Paystack: verify the reference once, then drop it from the URL so refreshes don't re-verify.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) return;
    router.replace(routes.order(id));
    paymentApi
      .verifyPayment(reference)
      .then((result) => setNotice(PAYMENT_NOTICE[result.status]))
      .catch(() => setNotice(PAYMENT_NOTICE.PENDING))
      .finally(() => void fetchOrder());
  }, [fetchOrder, id, router]);

  const order = isDemoMode
    ? state.orders.find((item) => item.id === id)
    : refreshed?.id === id
      ? refreshed
      : (live.data ?? null);

  if (loadState === "loading") {
    return (
      <BuyerPage title="Order" backHref={routes.orders} backLabel="Orders">
        <div className="grid gap-3" role="status" aria-label="Loading order">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </BuyerPage>
    );
  }

  if (loadState === "error") {
    return (
      <BuyerPage title="Order" backHref={routes.orders} backLabel="Orders">
        <ErrorState title="We couldn’t load this order" retry={live.retry} />
      </BuyerPage>
    );
  }

  if (!order)
    return (
      <BuyerPage
        title="Order not found"
        backHref={routes.orders}
        backLabel="Orders"
      >
        <div className="rounded-card border border-border bg-surface p-8 text-center">
          <p className="text-text-muted">This order is unavailable.</p>
          <Link className="mt-4 inline-block text-action" href={routes.orders}>
            Back to orders
          </Link>
        </div>
      </BuyerPage>
    );
  const isPickup = order.fulfillment === "pickup";
  const progressSteps = deriveOrderLifecycle(order);
  const progressMessage = currentOrderMessage(order);
  const lifecycleStage = inferLifecycleStage(order);
  const needsPriceApproval = order.priceRevision?.status === "pending";
  const mayPay = canPayOrder(order);
  const mayCancel = canCancelOrder(order);
  const runnerConversationId = `runner-order-${order.id}`;
  const vendorConversationId =
    order.vendorConversationId ??
    (order.service === "food" ||
    order.service === "grocery" ||
    order.service === "pharmacy"
      ? "conversation-store"
      : "conversation-runner");
  const conversationId =
    order.service === "package" || order.service === "errand"
      ? runnerConversationId
      : vendorConversationId;

  const approveRevision = async () => {
    if (isUpdating) return;
    if (isDemoMode) {
      approveOrderPrice(order.id);
      setNotice("Updated total approved. You can now pay.");
      return;
    }
    setIsUpdating(true);
    try {
      await orderApi.confirmPriceRevision(order.id, { approved: true });
      await fetchOrder();
      setNotice("Updated total approved. You can now pay.");
    } catch (error) {
      setNotice(actionErrorNotice(error, "update"));
    } finally {
      setIsUpdating(false);
    }
  };

  const startPayment = async () => {
    if (isPaying || isDemoMode) return;
    setIsPaying(true);
    try {
      const payment = await paymentApi.initializePayment(order.id, routes.order(order.id));
      window.location.assign(payment.authorizationUrl);
    } catch (error) {
      setNotice(actionErrorNotice(error, "pay"));
      setIsPaying(false);
    }
  };

  const requestCancellation = async () => {
    if (!mayCancel) {
      setNotice("This request can no longer be cancelled online.");
      return;
    }
    if (isUpdating) return;
    if (!window.confirm("Cancel this request? If you already paid, the refund goes back to your original payment method.")) return;
    if (isDemoMode) {
      cancelOrder(order.id);
      setNotice("Your cancellation request has been recorded.");
      return;
    }
    setIsUpdating(true);
    try {
      await orderApi.cancelOrder(order.id);
      await fetchOrder();
      setNotice("Cancellation recorded. Any payment is refunded to your original payment method.");
    } catch (error) {
      setNotice(actionErrorNotice(error, "cancel"));
    } finally {
      setIsUpdating(false);
    }
  };
  return (
    <BuyerPage
      eyebrow={order.orderNumber ? `Order #${order.orderNumber}` : order.id}
      title={order.title}
      backHref={routes.orders}
      backLabel="Orders"
      description={`${order.vendor ? `${order.vendor} · ` : ""}${formatLagosDate(order.placedAt)}`}
      actions={
        <div className="flex items-center gap-2">
          {order.checkoutMode === "express" && (
            <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
              Express order
            </span>
          )}
          <StatusPill
            tone={
              order.status === "active"
                ? "info"
                : order.status === "completed"
                  ? "success"
                  : order.status === "cancelled"
                    ? "warning"
                    : "neutral"
            }
          >
            {order.status}
          </StatusPill>
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-card border border-border bg-surface p-4 shadow-card sm:p-5">
          <h2 className="text-base font-semibold">Order progress</h2>
          <div
            className={`mt-3 rounded-xl border px-3 py-2.5 text-sm ${
              progressMessage.tone === "danger"
                ? "border-danger/20 bg-danger-soft"
                : progressMessage.tone === "info"
                  ? "border-info/20 bg-info-soft"
                  : progressMessage.tone === "warning"
                    ? "border-warning/20 bg-warning-soft"
                    : "border-success/20 bg-success-soft"
            }`}
          >
            <p className="font-medium text-text">{progressMessage.title}</p>
            <p className="mt-0.5 text-xs leading-5 text-text-muted">
              {progressMessage.body}
            </p>
          </div>
          {notice && (
            <p
              className="mt-3 rounded-lg bg-surface-brand-soft px-3 py-2 text-xs leading-5 text-text"
              role="status"
            >
              {notice}
            </p>
          )}
          {needsPriceApproval && order.priceRevision && (
            <section
              aria-labelledby="price-revision-title"
              className="mt-3 rounded-xl border border-warning/25 bg-warning-soft p-3"
            >
              <div className="flex gap-2">
                <AlertCircle
                  className="mt-0.5 shrink-0 text-warning"
                  size={17}
                  aria-hidden="true"
                />
                <div>
                  <h3
                    id="price-revision-title"
                    className="text-sm font-medium text-text"
                  >
                    Updated total needs approval
                  </h3>
                  <p className="mt-0.5 text-xs leading-5 text-text-muted">
                    {order.priceRevision.reason}
                  </p>
                </div>
              </div>
              <dl className="mt-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <dt className="text-xs text-text-muted">Previous total</dt>
                  <dd className="mt-0.5 text-text-muted line-through">
                    {formatNaira(order.priceRevision.previousTotalMinor)}
                  </dd>
                </div>
                <div className="text-right">
                  <dt className="text-xs text-text-muted">Updated total</dt>
                  <dd className="mt-0.5 font-semibold text-text">
                    {formatNaira(order.priceRevision.revisedTotalMinor)}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  className="min-h-10 px-4 text-xs"
                  onClick={approveRevision}
                  disabled={isUpdating}
                >
                  Approve updated total
                </Button>
                <Link
                  className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs font-medium text-action"
                  href={`${routes.messages}?conversation=${conversationId}`}
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  Contact {order.service === "food" ? "kitchen" : "store"}
                </Link>
              </div>
            </section>
          )}
          {mayPay && (
            <section
              aria-labelledby="payment-action-title"
              className="mt-3 rounded-xl border border-info/25 bg-info-soft p-3"
            >
              <div className="flex gap-2">
                <ShieldCheck
                  className="mt-0.5 shrink-0 text-info"
                  size={17}
                  aria-hidden="true"
                />
                <div>
                  <h3
                    id="payment-action-title"
                    className="text-sm font-medium text-text"
                  >
                    {lifecycleStage === "payment_failed"
                      ? "Payment needs attention"
                      : "Payment required"}
                  </h3>
                  <p className="mt-0.5 text-xs leading-5 text-text-muted">
                    {lifecycleStage === "payment_failed"
                      ? "Your earlier payment was not completed. Review the total and try again."
                      : order.service === "package"
                        ? "An eligible runner has accepted and the final platform fee is confirmed."
                        : "The provider has confirmed availability and the final total."}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-text-muted">Amount to pay</span>
                <strong className="font-semibold text-text">
                  {formatNaira(order.finalPriceMinor ?? order.totalMinor)}
                </strong>
              </div>
              <Button
                className="mt-3 min-h-10 w-full text-xs"
                onClick={startPayment}
                disabled={isPaying || isDemoMode}
                aria-busy={isPaying}
              >
                {isPaying
                  ? "Opening Paystack…"
                  : lifecycleStage === "payment_failed"
                    ? "Try payment again"
                    : "Pay with Paystack"}
              </Button>
              <p className="mt-2 text-xs text-text-muted">Payment pending until Paystack confirms it.</p>
            </section>
          )}

          {!isPickup && (
            <div className="mt-5">
              <OrderTrackingMap
                orderId={order.id}
                service={order.service}
                status={order.status}
                deliveryAddress={order.deliveryAddress}
                vendorName={order.vendor}
                runner={
                  order.runner
                    ? {
                        name: order.runner.name,
                        verified: order.runner.verified,
                        status: order.runner.status,
                        eta: order.runner.eta,
                        phone: order.runner.phone,
                        conversationId: runnerConversationId,
                      }
                    : null
                }
              />
            </div>
          )}

          <ol className="mt-5">
            {progressSteps.map((step, index) => {
              const isLast = index === progressSteps.length - 1;
              const stepTime = formatLifecycleTime(step.occurredAt);
              return (
                <li
                  key={step.id}
                  className="grid grid-cols-[32px_minmax(0,1fr)] gap-3"
                >
                  <div className="relative flex justify-center">
                    <span
                      className={`z-10 grid size-7 shrink-0 place-items-center rounded-full ${
                        step.state === "completed"
                          ? "bg-success text-on-action"
                          : step.state === "current"
                            ? "border-2 border-action bg-surface text-action"
                            : "border border-border bg-surface text-text-muted"
                      }`}
                      role="img"
                      aria-label={`${step.label}: ${step.state}`}
                    >
                      {step.state === "completed" ? (
                        <Check size={14} aria-hidden="true" />
                      ) : step.state === "current" ? (
                        <CircleDot size={14} aria-hidden="true" />
                      ) : (
                        <Circle size={9} aria-hidden="true" />
                      )}
                    </span>
                    {!isLast && (
                      <span
                        className={`absolute top-7 bottom-0 w-px ${
                          step.state === "completed"
                            ? "bg-success"
                            : "bg-border"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div className={`min-w-0 ${isLast ? "pb-0" : "pb-5"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <p
                        className={`text-sm font-medium ${
                          step.state === "upcoming"
                            ? "text-text-muted"
                            : "text-text"
                        }`}
                      >
                        {step.label}
                      </p>
                      {stepTime && (
                        <time
                          dateTime={step.occurredAt}
                          className="shrink-0 text-xs text-text-muted"
                        >
                          {stepTime}
                        </time>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs leading-5 text-text-muted">
                      {step.description}
                    </p>
                    {step.state === "current" && (
                      <p className="mt-1 text-xs font-medium text-action">
                        Current step
                      </p>
                    )}
                    {isLast && step.state === "completed" && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-success">
                        <Check size={12} aria-hidden="true" />
                        Completed
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <aside className="space-y-4">
          {!isPickup && (order.runner || order.service === "package") && (
            <section
              aria-labelledby="delivery-handover-title"
              className="rounded-card border border-border bg-surface p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-brand-soft text-action">
                  <ShieldCheck size={18} aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="delivery-handover-title"
                    className="text-sm font-semibold"
                  >
                    Delivery Safeguards & Verification
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-text-muted">
                    QuickErrand coordinates verified runner matching and secure PIN handover for this delivery.
                  </p>
                </div>
              </div>

              {order.runner && (
                <div className="border-t border-border pt-3">
                  <div className="flex items-start gap-3">
                    {order.runner.avatar ? (
                      <Avatar name={order.runner.name} src={order.runner.avatar} size={40} />
                    ) : (
                      <UserRound
                        className="mt-0.5 shrink-0 text-action"
                        size={18}
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium text-text">
                        {order.runner.name}
                        {order.runner.verified ? " · Verified student runner" : ""}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-text-muted">
                        {order.runner.status}
                        {order.runner.eta ? ` · ETA ${order.runner.eta}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {order.runner.phone && (
                      <a
                        href={`tel:${order.runner.phone}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-surface hover:bg-surface-subtle text-text transition-colors shadow-xs"
                      >
                        <Phone className="size-3.5 text-text-muted" aria-hidden="true" />
                        <span>Call runner</span>
                      </a>
                    )}
                    <Link
                      href={`${routes.messages}?conversation=${runnerConversationId}&orderId=${order.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-action hover:opacity-90 text-on-action transition-opacity shadow-xs"
                    >
                      <MessageCircle className="size-3.5" />
                      <span>Message runner</span>
                    </Link>
                  </div>
                </div>
              )}

              {order.pickupPin && (
                <div className="rounded-xl border border-action/30 bg-surface-brand-soft p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-action flex items-center gap-1.5">
                        <KeyRound className="size-3.5" /> Pickup Handover PIN
                      </p>
                      <p className="mt-1 text-[11px] text-text-muted leading-4">
                        Share this 4-digit PIN with {order.runner?.name || "the runner"} when they arrive to collect the package/cylinder.
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-base font-bold tracking-widest text-action shadow-sm shrink-0">
                      {order.pickupPin}
                    </div>
                  </div>
                </div>
              )}

              {order.deliveryPin && (
              <div className="rounded-xl border border-action/30 bg-surface-brand-soft p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-action flex items-center gap-1.5">
                      <KeyRound className="size-3.5" /> Your Delivery Handover PIN
                    </p>
                    <p className="mt-1 text-[11px] text-text-muted leading-4">
                      Give this 4-digit PIN to {order.runner?.name || "your runner"} when they arrive with your order. Never share this PIN beforehand.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-base font-bold tracking-widest text-action shadow-sm shrink-0" data-testid="delivery-pin">
                    {order.deliveryPin}
                  </div>
                </div>
              </div>
              )}
            </section>
          )}
          <section
            aria-labelledby="request-summary-title"
            className="rounded-card border border-border bg-surface p-4 sm:p-5"
          >
            <h2 id="request-summary-title" className="text-base font-semibold">
              Request summary
            </h2>
            <dl className="mt-3 divide-y divide-border">
              {(
                [
                  ["Items", order.subtotalMinor],
                  ["Delivery", order.deliveryFeeMinor],
                  ["Service fee", order.serviceFeeMinor],
                  ["Urgency fee", order.urgencyFeeMinor],
                  ["VAT", order.vatMinor],
                  ["Tip", order.tipMinor],
                ] as Array<[string, number | undefined]>
              )
                .filter(([, amount]) => (amount ?? 0) > 0)
                .map(([label, amount]) => (
                  <SummaryRow key={label} icon={<CreditCard size={18} />} label={label} value={formatNaira(amount ?? 0)} />
                ))}
              <SummaryRow
                icon={<CreditCard size={18} />}
                label={order.paymentStatus === "confirmed" ? "Total paid" : "Total"}
                value={formatNaira(order.finalPriceMinor ?? order.totalMinor)}
                strong
              />
              <SummaryRow
                icon={<MapPin size={18} />}
                label={isPickup ? "Pickup point" : "Delivery point"}
                value={
                  isPickup
                    ? (order.vendor ?? "Selected vendor")
                    : (order.deliveryAddress ?? "To be confirmed")
                }
              />
              <SummaryRow
                icon={<Bike size={18} />}
                label="Fulfillment"
                value={isPickup ? "Pickup" : "Runner delivery"}
              />
              {order.scheduledWindow && (
                <SummaryRow
                  icon={<Circle size={16} />}
                  label="Service window"
                  value={order.scheduledWindow}
                />
              )}
            </dl>
          </section>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="space-y-2">
              {order.runner && (
                <Link
                  className="text-xs font-semibold text-action hover:underline flex items-center gap-1.5"
                  href={`${routes.messages}?conversation=${runnerConversationId}&orderId=${order.id}`}
                >
                  <MessageCircle className="size-3.5" /> Open runner conversation ({order.runner.name}) →
                </Link>
              )}
              <Link
                className="text-xs font-medium text-action hover:underline flex items-center gap-1.5"
                href={`${routes.messages}?conversation=${vendorConversationId}&orderId=${order.id}`}
              >
                <MessageCircle className="size-3.5" />
                {order.service === "package" || order.service === "errand"
                  ? "Open support conversation →"
                  : "Open store conversation →"}
              </Link>
            </div>
            {mayCancel && (
              <Button
                variant="ghost"
                className="mt-2 w-full text-danger"
                onClick={requestCancellation}
                disabled={isUpdating}
              >
                {isUpdating ? "Cancelling..." : "Cancel request"}
              </Button>
            )}
          </div>
        </aside>
      </div>
    </BuyerPage>
  );
}

function formatLifecycleTime(occurredAt?: string) {
  if (!occurredAt) return undefined;
  return new Intl.DateTimeFormat("en-NG", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(new Date(occurredAt));
}

function SummaryRow({
  icon,
  label,
  value,
  strong = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 py-3 text-sm first:pt-1 last:pb-0">
      <dt className="flex items-center gap-2 text-text-muted">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-brand-soft text-action" aria-hidden="true">
          {icon}
        </span>
        {label}
      </dt>
      <dd
        className={`min-w-0 text-right font-medium text-text ${strong ? "font-semibold" : ""}`}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
