"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, LockKeyhole } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { StatusPill } from "@/components/ui/status-pill";
import { SegmentedTab, SegmentedTabs } from "@/components/ui/segmented-tabs";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { ApiError, financeApi, getStoredUser, type LedgerActivityDto } from "@/lib/api";
import { routes } from "@/lib/routes";

type Filter = "all" | "refund" | "payment";
type DisplayActivity = { id: string; orderId: string; label: string; amountMinor: number; status: "completed" | "pending" | "failed"; occurredAt: string; kind: "refund" | "payment" };

function canUseFallback(error: unknown) {
  return !(error instanceof ApiError) || error.status >= 500;
}

function toDisplayActivity(activity: LedgerActivityDto): DisplayActivity {
  return { id: activity.orderId, orderId: activity.orderId, label: `Order ${activity.orderNumber}`, amountMinor: -Math.abs(activity.amountKobo), status: activity.status === "paid" ? "completed" : activity.status, occurredAt: activity.occurredAt, kind: "payment" };
}

export function WalletScreen() {
  const { state } = useBuyerDemo();
  const [filter, setFilter] = useState<Filter>("all");
  const [apiActivities, setApiActivities] = useState<DisplayActivity[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const storedUser = getStoredUser();
  const isBuyer = storedUser?.activeRole === "BUYER" || storedUser?.roles.includes("BUYER") === true;

  useEffect(() => {
    let active = true;
    if (!isBuyer) return;
    financeApi.getBuyerActivity().then((result) => {
      if (active) setApiActivities(result.activities.map(toDisplayActivity));
    }).catch((error: unknown) => {
      if (!active) return;
      if (!canUseFallback(error)) {
        setLoadError("Your payment activity could not be loaded for this session.");
        setApiActivities([]);
      }
    });
    return () => { active = false; };
  }, [isBuyer]);

  const sourceActivities = apiActivities ?? state.walletActivities;
  const activities = useMemo(() => sourceActivities.filter((item) => filter === "all" || item.kind === filter), [sourceActivities, filter]);
  const pendingRefund = sourceActivities.filter((item) => item.kind === "refund" && item.status === "pending").reduce((sum, item) => sum + item.amountMinor, 0);
  const completedRefund = sourceActivities.filter((item) => item.kind === "refund" && item.status === "completed").reduce((sum, item) => sum + item.amountMinor, 0);

  return <BuyerPage eyebrow="Money activity" title="My Wallet" description="Follow payments and original-method refunds. This is a payment activity record, not a stored-value account.">
    <div className="grid gap-2.5 md:gap-4 md:grid-cols-3">
      <Summary label="Pending refunds" value={formatNaira(pendingRefund)} note="Processing—not spendable" />
      <Summary label="Completed refunds" value={formatNaira(completedRefund)} note="Returned by the payment provider" />
      <div className="rounded-card border border-border bg-surface-subtle p-3.5 sm:p-5"><div className="flex items-center gap-2 text-text-muted"><LockKeyhole className="size-4 sm:size-[18px]" /><p className="text-sm font-medium">QuickErrand credits</p></div><p className="mt-2 text-base font-semibold sm:mt-3 sm:text-lg">Not enabled</p><p className="mt-1 text-xs leading-5 text-text-muted">Available only after the legal and payment model is approved.</p></div>
    </div>
    <section className="mt-7">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Transaction history</h2><SegmentedTabs label="Wallet activity"><SegmentedTab active={filter === "all"} onClick={() => setFilter("all")}>All activity</SegmentedTab><SegmentedTab active={filter === "refund"} onClick={() => setFilter("refund")}>Refunds</SegmentedTab><SegmentedTab active={filter === "payment"} onClick={() => setFilter("payment")}>Payments</SegmentedTab></SegmentedTabs></div>
      {loadError && <p className="mt-4 rounded-card border border-danger/20 bg-danger-soft p-3 text-sm text-danger" role="alert">{loadError}</p>}
      <div className="mt-4 overflow-hidden rounded-card border border-border bg-surface">{activities.map((item) => <article key={item.id} className="flex items-center gap-3 border-b border-border p-4 last:border-0"><span className={`grid size-10 shrink-0 place-items-center rounded-full ${item.kind === "refund" ? "bg-success-soft text-success" : "bg-surface-subtle text-text-muted"}`}>{item.kind === "refund" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.label}</p><p className="mt-1 text-xs text-text-muted"><Link className="hover:text-action" href={routes.order(item.orderId)}>{item.orderId}</Link> · {formatLagosDate(item.occurredAt)}</p></div><div className="text-right"><p className="text-sm font-semibold">{item.amountMinor > 0 ? "+" : ""}{formatNaira(item.amountMinor)}</p><StatusPill tone={item.status === "completed" ? "success" : item.status === "failed" ? "warning" : "info"}>{item.status}</StatusPill></div></article>)}{!activities.length && <p className="p-8 text-center text-sm text-text-muted">No activity in this view.</p>}</div>
    </section>
  </BuyerPage>;
}

function Summary({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="rounded-card border border-border bg-surface p-3.5 shadow-card sm:p-5"><p className="text-sm text-text-muted">{label}</p><p className="mt-2 text-xl font-semibold sm:mt-3 sm:text-2xl">{value}</p><p className="mt-1 text-xs text-text-muted">{note}</p></div>;
}
