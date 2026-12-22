# Product and User Flows

**Status:** Proposed UX and workflow requirements, not implemented behavior. All flows assume the user is in a supported zone and service availability is confirmed by the server. Refer to [product scope](mvp-scope.md) and [workflow state ownership](../architecture/order-workflows.md).

## Shared navigation and account model

- Buyers: **Home | Orders | Wallet | Messages | Profile**.
- Runners: **Dashboard | Jobs | Wallet | Messages | Profile**.
- Vendor and operations surfaces use role-appropriate desktop navigation with responsive mobile layouts. A user with buyer and runner permissions switches modes from Profile; this changes the working surface, not identity or financial account ownership.
- Guest browsing may be allowed for public service/vendor discovery. Require authentication before creating an order, storing sensitive location details, messaging, payment, or accepting runner work. Exact guest/auth policy remains an approval item.
- Five services are intended MVP, but Gas Refill is orderable only after the compliance activation gate. Laundry is “Coming Soon”/not orderable in MVP.

## Food & Drinks

Services → Food & Drinks → available restaurant/food vendor directory → vendor storefront → menu categories → product → required variants/optional add-ons and quantity → cart → pickup or delivery → ASAP or valid service window → fee/runner mode if delivery.

The frontend determines the checkout mode dynamically based on structured eligibility data:

### A. Express Checkout (Eligible Kitchens)
For approved Food & Drinks vendors with `autoAcceptOrders: true`, `status: "Open"`, fixed non-zero item prices, and available runner capacity:
- Buyer reviews the full order total and clicks **Pay ₦X**.
- Order is confirmed immediately upon payment verification without a waiting screen.
- Kitchen begins preparation immediately with payment confirmed.
- QuickErrand coordinates runner assignment near readiness for delivery orders.
- **Express Delivery Timeline (5 stages):** 1. Payment confirmed → 2. Preparing order → 3. Runner assignment → 4. Pickup & delivery → 5. Delivered.
- **Express Pickup Timeline (4 stages, strictly no runner steps):** 1. Payment confirmed → 2. Preparing order → 3. Ready for collection → 4. Collected.

### B. Manual Confirmation (Standard Flow)
For vendors requiring explicit review, Groceries & Shops by default, price revision items, or when runner capacity is constrained:
- Buyer clicks **Submit order request**.
- Vendor reviews availability and proposes any needed price changes.
- Buyer explicitly approves proposed changes before payment is enabled.
- Buyer reviews the confirmed total and completes payment.
- **Manual Delivery Timeline (7 stages):** 1. Request submitted → 2. Kitchen confirmation → 3. Payment → 4. Preparing order → 5. Runner assignment → 6. Pickup & delivery → 7. Delivered.
- **Manual Pickup Timeline (6 stages, strictly no runner steps):** 1. Request submitted → 2. Kitchen confirmation → 3. Payment → 4. Preparing order → 5. Ready for collection → 6. Collected.

On mobile, customization is an accessible bottom sheet; on desktop it is a dialog. The vendor configures options, price, stock, hours, capacity, and busy/pause state. Pickup orders never enter runner dispatch or display delivery steps.

## Groceries & Shops

Services → shop directory → shop/storefront → searchable categories/products with unit, size, quantity and stock rules → cart. For an unlisted product, buyer uses **Ask Store**; vendor may issue a structured, expiring quote with product, quantity, price, availability, identity, and terms. Buyer explicitly adds/approves the quote; checkout revalidates quote and stock. Any changed price requires approval. Then use the applicable pickup/delivery, scheduling, payment, tracking, and proof flow.

Variable-weight goods, substitutions, and quantity changes require explicit pricing/consent rules before they are offered.

## Send Package

Services → Send Package → pickup/drop-off places and contacts → package description, size/weight band, handling and allowed-content confirmation → ASAP or scheduled pickup window → route/zone and package eligibility check → server fee quote → buyer pays (captured on verification) → automatic/preferred/open assignment; no runner → cancel and refund to original method → one eligible runner accepts → pickup proof → in-transit updates → recipient PIN or approved exception proof → completion, receipt, and optional tip.

Exact addresses and recipient details are withheld from unassigned runners. Prohibited, misdeclared, oversized, unsupported, or high-risk packages are rejected or sent to review under policy.

## Custom Errand

Services → Custom Errand → defined safe category → task instructions, route/locations, stops, recipient, constraints and permitted attachments → eligibility/prohibited-task review → ASAP or scheduled window → system-generated fee quote → assignment mode → buyer pays the quoted total (captured on verification; item costs are a capped estimate) → dispatch; a runner reviews the task and fixed earnings and accepts (no runner → cancel and refund to original method) → execution updates and proof → buyer completion/dispute path → runner earnings/tip.

Unsupported or ambiguous work does not enter standard dispatch. Any purchase must use an approved vendor quote/payment route; runners do not pay out of pocket. Scope changes require buyer consent and a revised price where applicable.

## Cooking Gas Refill (compliance-gated)

When activated: Gas Refill → verified station/provider → provider contact, operating state and availability → cylinder capacity/type/quantity and per-cylinder requested kg → collection/return location and service window → provider checks compatibility, condition, allowed quantity, final price, and service availability → qualified fulfillment method confirmed → itemized quote and buyer approval/payment → verified collection and custody transfer → station inspection/refill with measured quantity/receipt → authorized return → buyer confirms receipt → support/tip as policy allows.

Fulfillment choices may include station-operated authorized delivery or a separately approved QuickErrand gas-eligible transport partner. At runner signup, asking “interested in applying for gas work?” records interest only; it neither certifies a runner nor exposes gas jobs. Eligibility, training, vehicle/transport, insurance, and legal requirements must be reviewed separately. If provider confirmation changes the amount based on actual kilograms, obtain buyer approval or follow an approved maximum-authorization/refund rule—never silently debit more.

## Laundry & Dry Cleaning (later)

Provider directory → selected service and garment/bag details → pickup and return windows → provider quote/confirmation → collection job with sealed handover/item record → provider acknowledges custody and processing → Ready for Return → separate return delivery job/proof → buyer confirms items → damage/loss support route. Pickup and return runners may differ and have separate earnings/proofs.

## Wallet and financial surfaces

Buyer Wallet separates original-method refunds/history/status from any approved, non-transferable QuickErrand credits. Do not imply a refund is a credit. Runner Wallet separates pending earnings, payable earnings, paid-out amounts, tips, and failed/reversed payout status. It must not show buyer credits or characterize an internal payable as settled cash. See [wallet/ledger rules](../architecture/order-workflows.md) and [security/financial controls](../SECURITY.md).

## Vendor, runner, and operations flows

**Vendor:** application and verification → approval → configure business, catalog, hours and capacity → receive order/inquiry → accept/reject/propose a versioned change → prepare → mark ready → verify handover → review settlement/refund/dispute records.

**Runner:** account registration → apply for runner mode → identity/contact/transport and payout review → general approval → availability and allowed job types → optional gas-interest application (separate gate) → eligible offers with earnings and enough task information → accept/decline → assigned-only details → pickup/task proof → completion → earnings and payout history → support/incident report.

**Operations:** approve accounts/providers and policies → monitor orders/jobs/financial exceptions → intervene with scoped permission, reason and audit → reconcile provider/bank records → resolve cancellation, safety, custody, refund, dispute, and payout failures.

## Common interaction states

Every flow needs initial/loading, stale data, empty results, unavailable service/zone, validation, submission pending, success, retryable failure, terminal failure, offline/interrupted request, permission denied, and support escalation states. A client retry must reuse idempotency for the same user action. After an interrupted payment or assignment, refresh authoritative server state before offering “try again.” Preserve safe drafts locally, but do not locally assume payment, quote acceptance, or runner assignment succeeded.
