"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { financeApi, type PayableLedgerResponseDto } from "@/lib/api/finance.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { usePolling } from "./use-polling";

export const CASH_OUT_UNAVAILABLE = "Payouts not available yet – pending provider approval";

/** Earnings come only from the server ledger. No client-side payout status changes. */
export function RunnerWallet() {
  const [ledger, setLedger] = useState<PayableLedgerResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setLedger(await financeApi.getRunnerLedger());
      setError(null);
    } catch (err) {
      setError("Earnings could not be loaded.");
      throw err;
    }
  }, []);
  usePolling(load, { baseMs: 60000 });

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{error}</p>}
      <section className="rounded-card border border-border bg-surface p-5 shadow-card">
        <p className="text-xs text-text-muted">Earnings owed to you (ledger)</p>
        <p className="mt-1 text-3xl font-semibold">{ledger ? formatNaira(ledger.balanceKobo) : "—"}</p>
        <p className="mt-1 text-xs text-text-muted">This is what the ledger records as payable. It has not been paid out.</p>
        <Button className="mt-4" disabled title={CASH_OUT_UNAVAILABLE}>Cash out</Button>
        <p className="mt-2 text-xs text-text-muted">{CASH_OUT_UNAVAILABLE}</p>
      </section>
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {(ledger?.entries ?? []).map((e) => (
          <li key={e.transactionId} className="flex justify-between gap-3 p-3 text-sm">
            <span><span className="block">{e.description}</span><span className="text-xs text-text-muted">{formatLagosDate(e.occurredAt)}</span></span>
            <span className="font-medium">{formatNaira(e.amountKobo)}</span>
          </li>
        ))}
        {ledger && ledger.entries.length === 0 && <li className="p-6 text-center text-sm text-text-muted">No earnings recorded yet.</li>}
      </ul>
    </div>
  );
}
