# Order, Payment, Dispatch, Scheduling, and Wallet Workflows

**Status:** Target state and sequencing model; partly implemented in `apps/api` (see [STATUS.md](../STATUS.md) and [ADR-0006](../adr/ADR-0006-payment-capture-and-refunds.md) for the payment sequence the code uses). See [scope](../product/mvp-scope.md), [user flows](../product/user-flows.md), [database design](database-design.md), and [API design](api-design.md).

## State ownership

Do not use one universal `order.status` to represent independent concerns. Maintain histories for:

- Commercial request/parent order and vendor suborders.
- Provider confirmation and buyer-approved quote revision.
- Payment authorization, capture, refund, chargeback, and provider settlement.
- Delivery job, runner offers, provisional acceptance, confirmed assignment, custody, and proof.
- Service-specific fulfillment (preparing/ready, task execution, package custody, gas station processing/return, later laundry collection/return).
- Buyer credits (only if approved), runner earnings/tips, payout batches, and disputes.

The customer-facing summary is derived. Each transition records actor/system, timestamp, reason, version, and correlation ID. Accepted order/task details and quotes are immutable snapshots.

## Hybrid Checkout Architecture & Service Workflows

QuickErrand operates a **Hybrid Checkout System** combining Glovo-style **Express Checkout** with **Manual Vendor Confirmation**. Checkout mode is evaluated dynamically on the server from structured vendor, catalog, and capacity eligibility criteria—never hardcoded by vendor category.

```mermaid
flowchart TD
    Cart["Buyer Cart & Checkout"] --> Eval{"Evaluate Eligibility<br/>(determineCheckoutMode)"}
    
    Eval -->|"Food + AutoAccept + Open +<br/>Valid Pricing + Runner Supply"| ExpressPath["A. Express Checkout<br/>(One-Payment Flow)"]
    Eval -->|"Grocery / Manual Kitchen /<br/>Price Revision / Constrained Supply"| ManualPath["B. Manual Confirmation<br/>(Request-First Flow)"]
    
    subgraph Express ["Express Checkout (Glovo-Style)"]
        ExpressPath --> ServerQuoteExp["Server Locks Quote &<br/>Leases Inventory Hold"]
        ServerQuoteExp --> PayOnce["Single Action: 'Pay ₦X'"]
        PayOnce --> VerifyPayExp["Independent Backend<br/>Payment Verification"]
        VerifyPayExp --> AutoAccept["Order Confirmed via Prior<br/>Vendor Authorization"]
        AutoAccept --> PrepExp["Kitchen Notified &<br/>Begins Preparation"]
        PrepExp --> DispatchGateExp{"Fulfillment Mode?"}
        DispatchGateExp -->|"Delivery"| JITDispatchExp["Dispatch Runner<br/>Near Food Readiness"]
        DispatchGateExp -->|"Pickup"| ReadyCounterExp["Ready for Collection<br/>(No Runner Dispatched)"]
    end
    
    subgraph Manual ["Manual Confirmation (Standard)"]
        ManualPath --> SubmitReq["Action: 'Submit Order Request'"]
        SubmitReq --> AwaitVendor["Status: Awaiting Vendor Confirmation"]
        AwaitVendor --> VendorReview["Vendor Checks Stock & Pricing"]
        VendorReview --> RevisionCheck{"Price/Stock<br/>Change?"}
        RevisionCheck -->|"Yes"| BuyerApproval["Buyer Explicitly Approves<br/>Proposed Revision"]
        RevisionCheck -->|"No"| LockManual["Server Locks Final Payable Total"]
        BuyerApproval --> LockManual
        LockManual --> NotifyPay["Notify Buyer: Payment Required"]
        NotifyPay --> PayManual["Buyer Pays Confirmed Total"]
        PayManual --> VerifyPayMan["Independent Backend<br/>Payment Verification"]
        VerifyPayMan --> PrepMan["Vendor Begins Packing / Prep"]
        PrepMan --> DispatchGateMan{"Fulfillment Mode?"}
        DispatchGateMan -->|"Delivery"| JITDispatchMan["Dispatch Runner Near Readiness"]
        DispatchGateMan -->|"Pickup"| ReadyCounterMan["Ready for Collection<br/>(No Runner Dispatched)"]
    end
    
    JITDispatchExp --> Fulfilled["Verified Handover & Completion"]
    ReadyCounterExp --> Fulfilled
    JITDispatchMan --> Fulfilled
    ReadyCounterMan --> Fulfilled
```

---

### 1. Food & Drinks — Express Checkout (Preferred Flow)

Express Checkout provides a seamless, one-action customer experience for qualifying campus kitchens:

1. **Cart & Options:** Buyer browses an approved kitchen, selects dishes, required variants, and optional add-ons. Cart is single-vendor.
2. **Checkout Parameters:** Buyer chooses **Pickup** or **Delivery**, delivery location (with landmark notes), scheduling window (ASAP or named window), and optional runner tip.
3. **Backend Eligibility Validation:** The server evaluates eligibility in real-time:
   - Vendor kind is `food`.
   - `vendor.auto_accept_orders = TRUE`.
   - `vendor.status = 'OPEN'`.
   - All cart items have fixed, valid prices (`unit_price_kobo > 0`) and `available = TRUE`.
   - If delivery is selected, active campus runner capacity is available.
4. **Server Price Locking & Inventory Reservation:**
   - Server calculates the authoritative total: item subtotal, platform service fee, delivery fee (if applicable), and tip.
   - Server locks the quote snapshot with an expiration timestamp (`expires_at = NOW() + 15 minutes`).
   - Server reserves inventory via an atomic lease (`reserved_until`). Simultaneous orders cannot oversell limited meals.
5. **Single Payment Action:** Checkout displays one primary button: **Pay ₦X**.
6. **Payment Processing:** Buyer completes transaction through the approved gateway (or development simulation).
7. **Independent Server Verification:** The backend verifies payment directly with the provider (reference, integer kobo amount, currency `NGN`, success evidence). Client redirects or client-supplied success responses are untrusted.
8. **Automatic Acceptance:** The order is marked `CONFIRMED` under the kitchen's preconfigured authorization. **The buyer is never prompted to re-approve an unchanged price.**
9. **Kitchen Preparation:** Kitchen receives the confirmed, paid order and immediately starts preparation.
10. **Just-In-Time Runner Dispatch (Delivery Only):** For delivery orders, QuickErrand matches an eligible runner **near food readiness** (`ready_at - estimated_transit_time`), eliminating runner wait time at the kitchen.
11. **Tracking & Completion:** Buyer tracks real-time progress (`Preparing` → `Runner Assigned` → `In Transit` → `Delivered`). Delivery requires valid handover PIN.

*Express Fallback Rule:* If any eligibility check fails (kitchen busy/closed, item unpriced, or delivery capacity exhausted), the system routes the order to the **Manual Confirmation** workflow without taking payment.

---

### 2. Food & Drinks — Manual Confirmation

Used when a kitchen does not enable automatic acceptance or when special meal requests require verification:

1. **Submission:** Buyer reviews estimated total and clicks **Submit Order Request**. Order status: `AWAITING_VENDOR_CONFIRMATION`.
2. **Kitchen Review & Response Window:** The kitchen has a configurable response window (e.g., 10 minutes). The kitchen can:
   - *Accept as-is:* Commits preparation time. Order status moves to `PAYMENT_REQUIRED`.
   - *Propose price/item revision:* E.g. add-on cost adjustment or substitute protein. Status moves to `PRICE_REVISION_REQUESTED`.
   - *Reject:* Order cancelled; reason recorded; buyer notified.
3. **Explicit Buyer Approval:** If a price revision was proposed, the buyer must explicitly approve the revised total via `POST /api/v1/orders/:id/confirm-price`. Chat messages cannot modify order pricing.
4. **Payment Window:** Once accepted/approved, the payable amount is locked and the buyer is notified immediately. A payment timer is started (e.g., 15 minutes). If payment is not completed before expiry, the reservation is released and the order is marked `EXPIRED`.
5. **Payment Verification & Preparation:** Upon independent verification, order moves to `PREPARING`.
6. **Dispatch & Fulfillment:** Delivery orders dispatch runners near readiness. Pickup orders notify the buyer when ready.

---

### 3. Groceries & Shops — Confirmation-First Checkout

Groceries and provisions operate on a **confirmation-first workflow by default** due to dynamic shelf stock, brand substitutions, and variable packaging:

1. **Order Request:** Buyer selects items and submits request. No payment is collected upfront.
2. **Store Inventory & Stock Check:** Store staff inspects shelves, verifies availability, and confirms or proposes substitutions.
3. **Structured Quotes for Unlisted Items:** For custom requests or unlisted goods, the store uses the **Ask Store** structured quote mechanism (with item name, quantity, unit price in kobo, and expiry).
4. **Buyer Consent:** Buyer reviews and approves substitutions and any price adjustments.
5. **Locked Payment:** Backend locks the final payable amount, issues payment intent, and collects payment.
6. **Packing & Fulfillment:** Store packs the verified items. Dispatch routes runner for delivery or notifies buyer for in-store pickup counter collection.
7. *Future Evolution:* Verified high-volume stores with synchronized real-time barcode inventory may apply for Express Checkout under the same criteria as kitchens.

---

### 4. Standalone Send Package & Custom Errand

Task-based services are fundamentally distinct from vendor commerce and follow independent lifecycles:

1. **Task Scope & Eligibility:**
   - *Send Package:* Validates pickup/drop-off campus locations, package weight/size category, declared contents, and prohibited item declarations.
   - *Custom Errand:* Validates task instructions against permissible campus categories. Vague or high-risk requests trigger admin review.
2. **Deterministic Fee Calculation:** Backend calculates server-controlled delivery fee, urgency surcharge, and platform fee. **Buyers cannot bid or negotiate fees.**
3. **Payment first (current code):** Buyer pays the server-quoted total; payment is captured on verification. Buyer-declared item costs for errands are labelled estimates and capped (cap pending owner decision).
4. **Runner Matching & Acceptance:** Dispatch starts after verified payment. If no runner accepts within the dispatch window, the order is cancelled and refunded to the original payment method. See [ADR-0006](../adr/ADR-0006-payment-capture-and-refunds.md).
5. **No Blind Purchases:** Runners never pay out of pocket for errand purchases. Any required item purchases must use an approved vendor quote with prior buyer payment.
6. **Secure Completion:** Handover requires recipient PIN verification or verified photo handover proof.

---

### 5. Cooking Gas Regulatory Gate (Pharmacy out of scope)

- **Cooking Gas Refill:** Remains strictly gated (server-side `ENABLE_GAS_SERVICE`, default off). Dispatch only to runners whose per-service gas eligibility is approved, evidenced and unexpired. Runner signup interest is not qualification. Transport requires verified certification, container safety inspection, and audited station weigh-in records. Ordering remains disabled until operational compliance gates are signed off.
- **Pharmacy:** Out of scope. Not offered, including OTC items, pending PCN/NAFDAC counsel review. Order creation rejects it server-side.

---

### 6. Strict Pickup Isolation Rule

**Pickup orders must NEVER trigger runner dispatch.**
- When `fulfillment_type = 'PICKUP'`:
  - Delivery fees and runner tips are strictly 0.
  - No `fulfillment_jobs` dispatch record is created.
  - Order lifecycle progresses: `Payment Confirmed` → `Preparing / Packing` → `Ready for Collection` → `Collected`.
  - Vendor staff records buyer handover directly in the vendor portal.

---

### 7. Financial Allocation & Double-Entry Ledger Mapping

Fees come from the active, versioned pricing policy stored in the database (`pricing_policies`; drafts need a second admin to approve and apply only to future quotes). **Seed values, pending owner approval:** delivery ₦500 base for the first 2 km, then ₦100 per 500 m; service fee 5% of subtotal clamped to ₦100–₦500; vendor commission 10% of subtotal; platform share 15% of the delivery fee; VAT 7.5% (taxable base pending accountant confirmation). Worked example: [business model](../product/business-model.md).

$$\text{Buyer Paid Total} = \text{Vendor Subtotal} + \text{Service Fee} + \text{Delivery Fee} + \text{VAT} + \text{Runner Tip}$$

1. **Vendor Proceeds:** subtotal minus vendor commission. Held in Vendor Payable until settlement (settlement not built).
2. **Runner Earnings:** delivery fee minus platform delivery share. Recognised into Runner Payable **at delivery** (not at capture). Payouts are not built — pending [ADR-0007](../adr/ADR-0007-runner-payouts.md).
3. **Runner Tip:** 100% of the tip goes to the runner's earnings obligation.
4. **Platform Revenue:** service fee + vendor commission + platform delivery share, minus payment processing cost.
5. **Payout fees:** none defined — pending ADR-0007.
6. **Decoupled Payouts:** Vendor settlements and runner payouts are independent processes. Ledger obligations are not bank settlement until confirmed by the provider/bank.
5. Buyer approves the final quote and payment arrangement. If price depends on measured refill, use a provider-confirmed quote/max authorization with an explicit capture/refund rule; do not silently capture more than approved.
6. Track chain of custody: cylinder ID/description and condition, collection proof, station handoff, station inspection and rejection reason if any, actual fill weight and receipt, return handover, and buyer receipt confirmation.
7. Gas delivery assignment is filtered by separately approved gas eligibility; never broadcast to the ordinary runner pool. If no approved transport is available, do not proceed. Stop-work/escalation is required for leaks, unsafe cylinders, mismatches, incident, or unauthorized route.
8. Refund, rejected-cylinder, partial service, custody loss, incident, partner payout, and dispute policies must be defined before activation. Provider settlement and any qualified partner payout are separate ledger obligations.

This document does not decide whether an individual student/vehicle can legally or safely carry a cylinder. That is a Phase 0 approval gate.

## Runner assignment modes

- **Automatic (default):** hard eligibility checks first (verification, service capability, location freshness, capacity, transport, job/time constraints), then deterministic ranking for pickup ETA, workload, reliability and fairness.
- **Preferred runner:** buyer selection sends a provisional invitation, not a guarantee or instruction to travel. Default fallback asks buyer; automatic fallback only with explicit consent.
- **Open request:** bounded eligible pool, no precise dropoff before assignment, no bidding. First eligible acceptance wins with transactional compare-and-set/constraint; other offers close.
- **Provider-operated fulfillment:** specialist services may select their own approved team; record provider and accountable handler distinctly from an ordinary runner.

Offers carry unique attempt IDs, expiries, versioned earnings and idempotency. Stale/duplicate acceptance fails safely. Reassignment invalidates previous active ownership and prevents overlapping custody. Before pickup, rematch; after pickup, human-led recovery/handoff.

## ASAP and scheduled work

ASAP means earliest feasible service after the applicable provider, payment and dispatch conditions—not a guaranteed duration. Scheduled service is a disclosed window with a named timezone (`Africa/Lagos` for the initial region), represented as UTC instants plus timezone context.

At request, validate service/zone/provider hours and timing rules. Do not claim a runner is reserved unless an actual supported reservation exists. Do not hold an authorization for days unless the PSP allows it. A durable worker revalidates availability, route, payment readiness and runner supply at a configured cutoff, then starts dispatch near readiness. Failure leads to buyer-approved reschedule/alternative or cancellation/refund. Timers re-read current state and are safe under duplicate/late execution.

## Payments, ledger, buyer wallet, and runner wallet

QuickErrand is not assumed to be a bank, escrow holder, or e-money issuer. PSP allocation/split is not proof of settlement. Use an append-only balanced double-entry journal with separate control accounts for PSP clearing, vendor payable, runner payable, tips, QuickErrand fees, taxes, refunds, chargebacks, and approved credit liabilities. The authoritative accounting record must not be a mutable cached balance.

**Buyer Wallet:** shows refund history/destination/status. A refund goes to the original payment method where supported and policy requires; never convert all refunds into credits by default. Any buyer credit is a separate liability/product capability, disabled until counsel and PSP confirm the legal, contractual, safeguarding, redemption, expiry, and accounting model. No top-up, transfer, cash-out, or unrestricted withdrawal in MVP. If credits are approved, define how mixed credit/card tender unwinds on refund and prohibit cross-use with runner earnings.

**Runner Wallet:** read model over pending earnings, payable earnings, tips, payout initiated/succeeded/failed/reversed and history. Earned is not the same as available or paid. Define eligibility (verified job completion, dispute hold, provider settlement/payout policy) and avoid indefinite unexplained holds. Use approved payout rails. Pending or uncertain provider response is reconciled before retry. A failed/reversed payout remains a liability; post adjustment entries, do not delete.

Tips are separate, default zero, tied to the fulfilled job/runner, non-coercive, and not paid to a nonexistent assignment. If promising 100% to the runner, QuickErrand bears associated payment cost or explicitly obtains approval for a different disclosed policy.

## Cancellation, refunds, and failure compensation

Policies must be stage-specific and service-specific, disclosed before payment, and approved by buyer/vendor/runner agreements. Baseline:

| Point | Default handling to define/implement |
|---|---|
| Before provider acceptance/payment | Expire/cancel request; release any quote/slot, no refund entry |
| Authorized, not captured | Void authorization and release provisional dispatch |
| Captured, work not started | Apply published cancellation terms; issue provider refund/credit only as selected and approved |
| Vendor preparation/task execution started or runner en route | Support applies stage policy and compensation; audit the decision |
| Goods/package/cylinder in custody | No automatic full refund/completion; support-led safe return/recovery and dispute |
| Scheduled revalidation fails before dispatch | Notify; buyer-approved alternative/reschedule or cancel/refund |
| Refund/payout pending or failed | Show accurate processing state, retry idempotently, reconcile provider; do not report settled |

Partial refunds, partial grocery adjustments, multi-leg service recovery, rejected gas cylinders, chargebacks and payout reversals require explicit ledger mapping. Never edit historical postings; use new balanced reversals/adjustments and reason-coded audit entries.

## Transaction boundaries and recovery

1. A database transaction persists domain transition plus outbox intent.
2. Runner acceptance is an atomic compare-and-set; DB uniqueness/constraints enforce at most one active winner.
3. PSP authorization/capture/refund and payout occur outside DB transactions, with stable idempotency/provider references and authoritative webhook/query verification.
4. Ledger postings are balanced, append-only, unique by economic event/idempotency key; refunds and corrections are new postings.
5. Durable jobs have claim/lease, retries/backoff, dead-letter/operator alert and state recheck. Duplicate/out-of-order webhooks and jobs are harmless.
6. Regular reconciliation compares expected checkout/allocation/ledger obligations to PSP transactions, settlement reports, payout results and bank statements. Discrepancies surface to Finance Ops; no silent balancing adjustment.
