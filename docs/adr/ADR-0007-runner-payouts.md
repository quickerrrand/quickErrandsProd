# ADR-0007: Runner Payouts

- **Status:** Proposed – needs owner approval
- **Date:** 2026-12-22

## Context

Runners earn the delivery fee minus the platform delivery share (seed 15%) plus 100% of tips. AGENTS.md forbids building cash-out until the legal/provider model is approved. Holding runner money in a QuickErrand balance that runners can withdraw on demand may look like stored value / e-money (CBN) — needs confirmation by Nigerian counsel.

## What the code does

- At capture, the runner share is posted to an unassigned-runner clearing account.
- At delivery, `LedgerService.recognizeRunnerEarnings` moves it to that runner's **Runner Payable** (same transaction that sets DELIVERED; idempotent).
- **Payouts are not built.** No money leaves QuickErrand to runners through the app. There is no withdrawal fee.

## Options

| Option | Pros | Cons |
|---|---|---|
| **A. Scheduled automatic PSP transfers, no withdrawal fee (recommended)** — e.g. daily/weekly Paystack Transfer to a verified bank account for payable balance after a short dispute hold | No user-initiated "wallet withdrawals" → weaker stored-value argument; predictable; runners trust it; transfer fees are small and can be absorbed | QuickErrand pays transfer fees; needs bank-account verification, payout holds for fraud, reconciliation of failed transfers |
| B. On-demand cash-out with fee | Runners get money when they want; fee covers cost | Looks like a wallet (CBN risk); fee is unpopular with low-earning students; more fraud surface |
| C. Paystack split / subaccount per runner at payment time | Money never sits with QuickErrand | Runner not known at payment time; tips and refunds after split are hard; subaccount KYC per runner |
| D. Manual bank transfers by ops | No build cost | Error-prone, slow, no audit trail by default; does not scale |

## Recommendation

A, after counsel confirms no licence is needed for scheduled payouts of earned fees, with: verified bank account (name match), payout hold for new runners and disputed jobs, failed/reversed transfers posted as new ledger entries, and daily reconciliation against Paystack transfer reports. Remove any "admin-configured cash-out/withdrawal fee" design.

## Revisit when

Counsel's advice changes, transfer costs become material, or runners need instant payouts.
