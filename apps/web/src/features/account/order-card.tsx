"use client";

import Link from "next/link";
import {
  CalendarClock,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileText,
  Fuel,
  MapPin,
  Package,
  Pill,
  RotateCcw,
  ShoppingBag,
  Utensils,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { ApiError } from "@/lib/api/api-client";
import { orderApi } from "@/lib/api/order.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import type { BuyerService, DemoOrder } from "@/lib/buyer/types";
import { routes } from "@/lib/routes";

const services: Record<
  BuyerService,
  { label: string; icon: typeof ShoppingBag; tone: string }
> = {
  food: {
    label: "Food & Drinks",
    icon: Utensils,
    tone: "bg-warning-soft text-warning",
  },
  grocery: {
    label: "Groceries & Shops",
    icon: ShoppingBag,
    tone: "bg-success-soft text-success",
  },
  package: {
    label: "Send Package",
    icon: Package,
    tone: "bg-info-soft text-info",
  },
  errand: {
    label: "Custom Errand",
    icon: FileText,
    tone: "bg-surface-brand-soft text-action",
  },
  gas: { label: "Gas Refill", icon: Fuel, tone: "bg-danger-soft text-danger" },
  pharmacy: {
    label: "Pharmacy & Wellness",
    icon: Pill,
    tone: "bg-info-soft text-info",
  },
};

const isBackendOrder = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function mutationErrorNotice(error: unknown) {
  return error instanceof ApiError && error.status === 409
    ? "This request can no longer be cancelled."
    : "Couldn’t cancel this request. Try again.";
}

export function OrderCard({ order, onOrderChanged }: { order: DemoOrder; onOrderChanged?: () => Promise<void> | void }) {
  const { cancelOrder } = useBuyerDemo();
  const [notice, setNotice] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const service = services[order.service];
  const ServiceIcon = service.icon;
  const canCancel = order.status === "active" || order.status === "scheduled";
  const statusTone =
    order.status === "cancelled"
      ? "warning"
      : order.status === "active"
        ? "info"
        : order.status === "completed"
          ? "success"
          : "neutral";
  const mobileStatusSurface =
    order.status === "scheduled"
      ? "bg-info-soft lg:bg-surface-subtle"
      : order.status === "active"
        ? "bg-surface-brand-soft lg:bg-surface-subtle"
        : "bg-surface-subtle";

  return (
    <article className="relative overflow-hidden rounded-card border border-border bg-surface">
      <p className="sr-only" role="status" aria-live="polite">
        {notice}
      </p>
      <div className="flex flex-col gap-3 p-4 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(150px,.8fr)_minmax(130px,.55fr)_auto] lg:gap-5 lg:p-5 lg:items-center">
        <div className="flex min-w-0 gap-3 pr-20 lg:pr-0">
          <span
            className={`grid size-12 shrink-0 place-items-center rounded-xl lg:size-11 ${service.tone}`}
          >
            <ServiceIcon className="size-5 lg:size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-action">{service.label}</p>
            <h2 className="mt-0.5 wrap-break-word text-[12px] leading-5 font-medium lg:text-base lg:font-semibold">
              {order.title}
            </h2>
            <p className="mt-1 wrap-break-word text-[10px] leading-4 text-text-muted">
              {order.vendor ? `${order.vendor} · ` : ""}
              {order.orderNumber ? `#${order.orderNumber}` : order.id}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:contents">
          <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-text-muted lg:gap-2 lg:text-sm">
            <CalendarClock className="size-4 shrink-0 lg:size-4" />
            <span>
              <span className="block font-medium text-text">
                {order.scheduledWindow ?? formatLagosDate(order.placedAt)}
              </span>
              <span className="mt-0.5 block text-[11px] lg:text-xs">
                {order.scheduledWindow ? "Service window" : "Order date"}
              </span>
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 border-l border-border pl-3 text-[12px] text-text-muted lg:gap-2 lg:border-l-0 lg:pl-0 lg:text-sm">
            <span className="font-medium text-text">
              {formatNaira(order.totalMinor)}
            </span>
            <span className="text-[11px] lg:text-xs">Amount</span>
          </div>
        </div>
        <div className="absolute right-3 top-4 flex items-center gap-1.5 lg:static">
          {order.checkoutMode === "express" && (
            <span className="inline-flex items-center rounded-full bg-surface-brand-soft px-2 py-0.5 text-[10px] font-medium text-action">
              Express
            </span>
          )}
          <StatusPill tone={statusTone}>{order.status}</StatusPill>
        </div>
      </div>
      <div className="mx-3 border-t border-border bg-red-600 lg:mx-5" />
      <div
        className={`m-3 flex flex-col gap-2 rounded-xl px-3 py-2.5 lg:m-5 lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:px-4 lg:py-3 ${mobileStatusSurface}`}
      >
        <div className="flex min-w-0 items-start  gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-action lg:size-8">
            {order.status === "completed" ? (
              <FileText className="size-4" />
            ) : order.status === "cancelled" ? (
              <XCircle className="size-4" />
            ) : order.status === "scheduled" ? (
              <Clock3 className="size-4" />
            ) : (
              <MapPin className="size-4" />
            )}
          </span>
          <div>
            <p className="text-[12px]  font-medium lg:text-sm">{order.stage}</p>
            <p className="mt-0.5 text-[11px] leading-4 text-text-muted lg:text-xs lg:leading-5">
              {order.nextStep}
            </p>
          </div>
        </div>
        {order.refundStatus && (
          <Link
            href={routes.wallet}
            className="shrink-0 text-sm  font-medium text-warning hover:underline"
          >
            Refund {order.refundStatus} →
          </Link>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1 border-t border-border px-3 py-2.5 lg:flex lg:flex-wrap lg:gap-x-2 lg:gap-y-2 lg:px-5 lg:py-3">
        <Link
          className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-action px-3  text-[12px] font-medium text-on-action hover:bg-action-hover lg:min-h-9 lg:justify-start lg:gap-1.5 lg:border lg:border-action lg:bg-transparent lg:px-3 lg:text-sm lg:text-action lg:hover:bg-surface-brand-soft"
          href={routes.order(order.id)}
        >
          <MapPin className="hidden size-4  lg:block" />
          <span className="lg:hidden">View details</span>
          <span className="hidden lg:inline">
            {order.status === "active" ? "Track order" : "View details"}
          </span>
          <ChevronRight className="size-4 lg:hidden" />
        </Link>
        {order.status === "scheduled" && (
          <button
            className="hidden min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-text-muted hover:bg-surface-subtle lg:inline-flex"
            onClick={() =>
              setNotice(
                "Schedule editing is available from request details in this demo.",
              )
            }
          >
            <CalendarClock className="size-4" />
            Edit schedule
          </button>
        )}
        {order.status === "completed" && (
          <Link
            className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-2 text-[13px] text-text-muted hover:bg-surface-subtle lg:min-h-9 lg:justify-start lg:gap-1.5 lg:px-3 lg:text-sm"
            href={
              order.service === "food"
                ? routes.food
                : order.service === "grocery"
                  ? routes.groceries
                  : order.service === "pharmacy"
                    ? routes.pharmacy
                    : routes.home
            }
          >
            <RotateCcw className="size-4" />
            Reorder
          </Link>
        )}
        {canCancel && (
          <Button
            variant="ghost"
            className="min-h-10 px-2 text-[12px] text-danger lg:min-h-9 lg:px-3 lg:text-sm"
            disabled={isCancelling}
            onClick={async () => {
              if (!isBackendOrder(order.id)) {
                cancelOrder(order.id);
                setNotice(`${order.title} cancelled. Any applicable original-method refund is processing.`);
                return;
              }
              setIsCancelling(true);
              try {
                await orderApi.cancelOrder(order.id);
                await onOrderChanged?.();
                setNotice("Cancellation recorded.");
              } catch (error) {
                setNotice(mutationErrorNotice(error));
              } finally {
                setIsCancelling(false);
              }
            }}
          >
            {isCancelling ? "Cancelling..." : "Cancel"}
          </Button>
        )}
        <Link
          aria-label="Report issue"
          title="Report issue"
          className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-1 text-[13px] text-text-muted hover:bg-surface-subtle lg:ml-auto lg:min-h-9 lg:justify-start lg:gap-1.5 lg:px-2 lg:text-sm"
          href={`${routes.messages}?conversation=support`}
        >
          <CircleAlert className="size-4" />
          <span className="hidden min-[360px]:inline">Report issue</span>
          <ChevronRight className="hidden size-4 lg:block" />
        </Link>
      </div>
    </article>
  );
}
