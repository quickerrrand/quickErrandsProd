"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, SelectInput, TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { apiErrorMessage } from "@/lib/api/error-message";
import { financeApi, type PayableLedgerResponseDto } from "@/lib/api/finance.api";
import { PAYOUT_ACCOUNT_HOLD_HOURS, payoutApi, type BankDto, type PayoutAccountDto, type PayoutListDto, type PayoutStatus } from "@/lib/api/payout.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { usePolling } from "./use-polling";

export const PAYOUTS_PAUSED = "Payouts are paused until launch approval. Your earnings stay recorded and will be paid automatically once payouts start.";

const STATUS_LABEL: Record<PayoutStatus, { text: string; tone: "neutral" | "warning" | "success" | "info" }> = {
  PENDING: { text: "Scheduled", tone: "neutral" },
  HELD: { text: "On hold", tone: "warning" },
  PROCESSING: { text: "Sending", tone: "info" },
  PAID: { text: "Paid", tone: "success" },
  FAILED: { text: "Failed", tone: "warning" },
  REVERSED: { text: "Reversed", tone: "warning" },
};

/** Earnings and payouts come only from the server. Payouts are automatic: there is no withdraw button. */
export function RunnerWallet() {
  const [ledger, setLedger] = useState<PayableLedgerResponseDto | null>(null);
  const [payouts, setPayouts] = useState<PayoutListDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [nextLedger, nextPayouts] = await Promise.all([financeApi.getRunnerLedger(), payoutApi.listMyPayouts().catch(() => null)]);
      setLedger(nextLedger);
      setPayouts(nextPayouts);
      setError(null);
    } catch (err) {
      setError("Earnings could not be loaded.");
      throw err;
    }
  }, []);
  usePolling(load, { baseMs: 60000 });
  const paused = payouts?.payoutsEnabled !== true;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{error}</p>}
      <section className="rounded-card border border-border bg-surface p-5 shadow-card" aria-labelledby="earnings-title">
        <p id="earnings-title" className="text-xs text-text-muted">Earnings owed to you (ledger)</p>
        <p className="mt-1 text-3xl font-semibold">{ledger ? formatNaira(ledger.balanceKobo) : "—"}</p>
        <p className="mt-1 text-xs text-text-muted">Payouts go to your bank account automatically on a schedule. There is nothing to withdraw.</p>
        {paused && <p role="note" className="mt-3 rounded-xl bg-warning-soft p-3 text-xs text-warning">{PAYOUTS_PAUSED}</p>}
      </section>

      <PayoutAccountSection />

      <section className="rounded-card border border-border bg-surface" aria-labelledby="payouts-title">
        <h2 id="payouts-title" className="p-4 pb-0 font-medium">Payouts</h2>
        <ul className="divide-y divide-border">
          {(payouts?.data ?? []).map((payout) => {
            const label = STATUS_LABEL[payout.status] ?? { text: payout.status, tone: "neutral" as const };
            const when = payout.paidAt ?? payout.scheduledFor;
            return (
              <li key={payout.id} className="flex items-start justify-between gap-3 p-4 text-sm">
                <span>
                  <StatusPill tone={label.tone}>{label.text}</StatusPill>
                  {when && <span className="mt-1 block text-xs text-text-muted">{payout.paidAt ? "Paid" : "Scheduled for"} {formatLagosDate(when)}</span>}
                  {payout.failureReason && <span className="mt-1 block text-xs text-danger">{payout.failureReason}</span>}
                </span>
                <span className="font-medium">{formatNaira(payout.amountKobo)}</span>
              </li>
            );
          })}
          {payouts && payouts.data.length === 0 && <li className="p-6 text-center text-sm text-text-muted">No payouts yet.</li>}
          {!payouts && ledger && <li className="p-6 text-center text-sm text-text-muted">Payout history isn’t available right now.</li>}
        </ul>
      </section>

      <section className="rounded-card border border-border bg-surface" aria-labelledby="ledger-title">
        <h2 id="ledger-title" className="p-4 pb-0 font-medium">Earnings history</h2>
        <ul className="divide-y divide-border">
          {(ledger?.entries ?? []).map((e) => (
            <li key={e.transactionId} className="flex justify-between gap-3 p-3 text-sm">
              <span><span className="block">{e.description}</span><span className="text-xs text-text-muted">{formatLagosDate(e.occurredAt)}</span></span>
              <span className="font-medium">{formatNaira(e.amountKobo)}</span>
            </li>
          ))}
          {ledger && ledger.entries.length === 0 && <li className="p-6 text-center text-sm text-text-muted">No earnings recorded yet.</li>}
        </ul>
      </section>
    </div>
  );
}

function holdEndsAt(account: PayoutAccountDto): Date {
  return new Date(new Date(account.changedAt).getTime() + PAYOUT_ACCOUNT_HOLD_HOURS * 3_600_000);
}

function PayoutAccountSection() {
  const [account, setAccount] = useState<PayoutAccountDto | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    payoutApi.getMyPayoutAccount().then(
      (result) => !cancelled && setAccount(result),
      () => !cancelled && setLoadError(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const [openedAt] = useState(() => Date.now());
  const onHold = account ? holdEndsAt(account).getTime() > openedAt : false;

  return (
    <section className="rounded-card border border-border bg-surface p-4" aria-labelledby="payout-account-title">
      <h2 id="payout-account-title" className="font-medium">Payout bank account</h2>
      {loadError ? (
        <p role="alert" className="mt-2 text-sm text-danger">We couldn’t load your bank account. Refresh to try again.</p>
      ) : account === undefined ? (
        <p role="status" className="mt-2 text-sm text-text-muted">Loading…</p>
      ) : editing || account === null ? (
        <PayoutAccountForm
          hasExisting={Boolean(account)}
          cancel={account ? () => setEditing(false) : undefined}
          saved={(next) => {
            setAccount(next);
            setEditing(false);
          }}
        />
      ) : (
        <div className="mt-2 text-sm">
          <p>{account.accountName}</p>
          <p className="text-text-muted">{account.bankName ?? account.bankCode} · ••••{account.accountLast4}</p>
          {onHold && (
            <p role="note" className="mt-2 rounded-xl bg-warning-soft p-3 text-xs text-warning">
              For your security, payouts to this account start after {formatLagosDate(holdEndsAt(account).toISOString())} ({PAYOUT_ACCOUNT_HOLD_HOURS}-hour hold after a change).
            </p>
          )}
          {account.nameMatches === false && (
            <p role="note" className="mt-2 rounded-xl bg-warning-soft p-3 text-xs text-warning">
              The bank name doesn’t match your profile name, so payouts are held until our team reviews it.
            </p>
          )}
          <Button variant="secondary" className="mt-3" onClick={() => setEditing(true)}>Change bank account</Button>
        </div>
      )}
    </section>
  );
}

function PayoutAccountForm({ hasExisting, saved, cancel }: { hasExisting: boolean; saved: (account: PayoutAccountDto) => void; cancel?: () => void }) {
  const [banks, setBanks] = useState<BankDto[] | null>(null);
  const [banksError, setBanksError] = useState(false);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  // Name the bank returned for exactly this bank + number; cleared on any edit.
  const [resolved, setResolved] = useState<{ key: string; name: string | null } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = `${bankCode}:${accountNumber}`;
  const confirmed = resolved?.key === key;

  useEffect(() => {
    let cancelled = false;
    payoutApi.listBanks().then(
      (list) => !cancelled && setBanks([...list].sort((a, b) => a.name.localeCompare(b.name))),
      () => !cancelled && setBanksError(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!bankCode) return setError("Choose your bank.");
    if (!/^\d{10}$/.test(accountNumber)) return setError("Enter your 10-digit NUBAN account number.");
    setBusy(true);
    setError("");
    try {
      if (!confirmed) {
        // Step 1: show the account name before anything is saved.
        setResolved({ key, name: await payoutApi.resolveAccountName(bankCode, accountNumber) });
        return;
      }
      saved(await payoutApi.setMyPayoutAccount(bankCode, accountNumber));
    } catch (caught) {
      setError(apiErrorMessage(caught, { 400: "We couldn’t verify that account with the bank. Check the bank and number.", 422: "We couldn’t verify that account with the bank. Check the bank and number." }, "We couldn’t save your bank account. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-3 grid gap-3" onSubmit={submit} noValidate>
      {hasExisting && (
        <p role="note" className="rounded-xl bg-warning-soft p-3 text-xs text-warning">
          Changing your bank account pauses payouts for {PAYOUT_ACCOUNT_HOLD_HOURS} hours to protect you if someone else gets into your account.
        </p>
      )}
      <FormField label="Bank">
        <SelectInput value={bankCode} disabled={!banks} onChange={(event) => setBankCode(event.target.value)} required>
          <option value="">{banks ? "Choose your bank" : banksError ? "Banks unavailable — refresh" : "Loading banks…"}</option>
          {(banks ?? []).map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
        </SelectInput>
      </FormField>
      <FormField label="Account number" hint="10 digits. Must be an account in your own name.">
        <TextInput inputMode="numeric" autoComplete="off" value={accountNumber} maxLength={10} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, ""))} required />
      </FormField>
      {confirmed && (
        <p role="status" className="rounded-xl bg-surface-subtle p-3 text-sm">
          {resolved.name ? <>Account name: <strong>{resolved.name}</strong>. Is this you?</> : "The bank will confirm the account name when you save."}
        </p>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        {cancel && <Button type="button" variant="secondary" onClick={cancel}>Cancel</Button>}
        <Button type="submit" disabled={busy || !banks} aria-busy={busy}>{busy ? "Checking…" : confirmed ? "Yes, save this account" : "Check account"}</Button>
      </div>
    </form>
  );
}
