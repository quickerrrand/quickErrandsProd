"use client";

import { ApiError } from "@/lib/api/api-client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorState, Skeleton } from "@/components/ui/async-states";
import { apiErrorMessage } from "@/lib/api/error-message";
import { orderApi, type OrderQuoteRequestDto, type OrderQuoteResponseDto, type QuoteLineInput } from "@/lib/api/order.api";
import { formatNaira } from "@/lib/buyer/format";
import type { CartItem } from "@/lib/buyer/types";

/** Cart → quote lines. Only ids and quantities go to the server; prices never do. */
export function cartToQuoteLines(cart: CartItem[]): QuoteLineInput[] {
  return cart.map((item) =>
    item.inquiryId
      ? { inquiryId: item.inquiryId, quantity: item.quantity, optionIds: [] }
      : { catalogItemId: item.productId, quantity: item.quantity, optionIds: item.optionIds ?? [] },
  );
}

export const SERVICE_TYPE_BY_CART: Record<string, string> = {
  food: "FOOD_AND_DRINKS",
  grocery: "GROCERIES_AND_SHOPS",
};

/**
 * Fetches a server quote whenever `request` changes (debounced). Pass null to skip.
 * Stale responses are dropped so the displayed breakdown always matches the latest inputs.
 */
export function useOrderQuote(request: OrderQuoteRequestDto | null) {
  const [quote, setQuote] = useState<OrderQuoteResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const version = useRef(0);
  const key = request ? JSON.stringify(request) : null;

  const load = useCallback(async () => {
    const current = ++version.current;
    if (!key) {
      setQuote(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await orderApi.getOrderQuote(JSON.parse(key) as OrderQuoteRequestDto);
      if (current === version.current) setQuote(result);
    } catch (caught) {
      if (current === version.current) {
        setQuote(null);
        setError(apiErrorMessage(caught, {}, "We couldn’t price this order."));
      }
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [load]);

  // Re-quote when the server quote expires so the buyer never submits a stale price.
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(() => void load(), Math.max(new Date(quote.expiresAt).getTime() - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [load, quote]);

  return { quote, error, loading, retry: load };
}

export function QuoteBreakdown({
  quote,
  loading,
  error,
  retry,
  emptyHint,
}: {
  quote: OrderQuoteResponseDto | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  emptyHint?: string;
}) {
  if (error) return <ErrorState title="Price unavailable" message={error} retry={retry} />;
  if (loading && !quote) {
    return (
      <div className="grid gap-2" role="status" aria-label="Calculating price">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-5 w-full" />
        ))}
      </div>
    );
  }
  if (!quote) return emptyHint ? <p className="text-sm text-text-muted">{emptyHint}</p> : null;
  const rows: Array<[string, number]> = [
    ["Items", quote.subtotalKobo],
    ["Packaging", quote.packagingFeeKobo ?? 0],
    ["Delivery", quote.deliveryFeeKobo],
    ["Service fee", quote.serviceFeeKobo],
    ["Urgency fee", quote.urgencyFeeKobo],
    ["VAT", quote.vatKobo],
    ["Tip", quote.tipKobo],
  ];
  return (
    <div className="space-y-3 text-sm" aria-busy={loading}>
      {quote.lines?.length > 0 && (
        <dl className="space-y-1.5 border-b border-border pb-3" aria-label="Items in this quote">
          {quote.lines.map((line, index) => (
            <div key={`${line.catalogItemId ?? line.inquiryId ?? line.name}-${index}`} className="flex justify-between gap-3">
              <dt>
                {line.quantity} × {line.name}
                {line.isEstimate && <span className="text-text-muted"> (estimate)</span>}
                {(line.options ?? []).length > 0 && (
                  <span className="block text-xs text-text-muted">
                    {(line.options ?? []).map((option) => (option.priceDeltaKobo ? `${option.name} +${formatNaira(option.priceDeltaKobo)}` : option.name)).join(", ")}
                  </span>
                )}
              </dt>
              <dd className="shrink-0">{formatNaira(line.totalPriceKobo)}</dd>
            </div>
          ))}
        </dl>
      )}
      <dl className="space-y-2">
      {rows
        .filter(([label, amount]) => amount > 0 || label === "Items" || label === "Delivery" || label === "Service fee")
        .map(([label, amount]) => (
          <div key={label} className="flex justify-between">
            <dt className="text-text-muted">{label}</dt>
            <dd>{formatNaira(amount)}</dd>
          </div>
        ))}
      <div className="flex justify-between border-t border-border pt-3 font-semibold">
        <dt>Total</dt>
        <dd>{formatNaira(quote.totalKobo)}</dd>
      </div>
      </dl>
    </div>
  );
}

/** 409 (quote drift / key reuse) and 410 (expired quote) mean: fetch a fresh quote and let the buyer review the new total. */
export function isStaleQuoteError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.status === 410);
}

export const ORDER_CREATE_ERRORS = {
  409: "Your price changed. We’ve refreshed it, so please check the new total and confirm again.",
  410: "Your price expired. We’ve refreshed it, so please check the new total and confirm again.",
  SERVICE_DISABLED: "This service isn’t available right now.",
} as const;
