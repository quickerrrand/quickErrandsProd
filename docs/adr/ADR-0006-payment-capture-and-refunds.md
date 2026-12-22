# ADR-0006: Payment Capture and Refunds

- **Status:** Proposed – needs owner approval
- **Date:** 2026-12-22
- **Supersedes (if approved):** [ADR-0003](ADR-0003-payment-and-dispatch-sequencing.md)

## Context

ADR-0003 chose authorise → provisional runner → capture. In Nigeria most buyers pay by bank transfer, USSD or card through Paystack. Transfer and USSD have no separate authorisation step — money moves at payment — and card pre-authorisation is not generally available for this merchant model. So ADR-0003 cannot be implemented as written. The code already captures on payment.

## What the code does (after the Dec 2026 fix pass)

1. **Quote:** server computes the total from a stored quote and the active pricing policy. Client prices are never accepted.
2. **Pay:** the payments initialize endpoint creates a Paystack transaction; the callback URL is built server-side from `WEB_APP_URL` + an allowlisted path.
3. **Capture:** the order is marked paid only after a server-side Paystack `verify` call confirms reference, amount and currency — whether triggered by a signed (HMAC-verified) `charge.success` webhook or by the buyer's authenticated verify request. Browser redirects are not evidence.
4. **Fulfil:** vendor orders → vendor prepares → dispatch starts when the order is ready. Package/errand orders → dispatch starts after verified payment.
5. **Refund to original method** via Paystack when: the order is cancelled (buyer/vendor/admin per stage rules), no runner accepts, or the order is no longer payable when payment arrives (e.g. expired). The refund is recorded PENDING and marked refunded only on provider evidence (`refund.processed` webhook or verify).
6. **Idempotency:** unique provider reference per payment intent; webhook events deduplicated; `refundOrder` is idempotent per order; ledger postings are unique per economic event; order creation requires an `Idempotency-Key`.

Status: integrated against the Paystack API; **not tested in production or with live keys**.

## Options

| Option | Pros | Cons |
|---|---|---|
| **A. Capture on payment, refund on failure (current code, recommended)** | Works for card, transfer and USSD; simple; matches Paystack | Buyer money is taken before a runner is secured; refunds take days (bank dependent) and Paystack fees may not be returned; more refunds = support load |
| B. Authorise then capture (ADR-0003) | No charge until runner secured | Not available for transfer/USSD; card auth windows short; more states |
| C. Pay on delivery (cash/transfer to runner) | No refunds; familiar locally | Runner handles cash (safety, fraud, reconciliation); vendor non-payment risk; conflicts with "no runner-funded purchases" |
| D. Capture after vendor confirms + runner provisionally accepts | Fewer refunds than A | Buyer must return to pay later; abandonment; runner waits idle |

## Recommendation

Approve A, with: a published refund policy and timeline (FCCPC), a cap on time-to-dispatch before automatic refund, monitoring of refund rate, and reconciliation of refunds against Paystack reports. Whether Paystack's fee on refunded orders is absorbed by QuickErrand is an owner decision.

## Revisit when

Refund rate exceeds an agreed threshold, Paystack (or another CBN-licensed PSP) offers pre-authorisation for these methods, or a pay-on-delivery pilot is approved.
