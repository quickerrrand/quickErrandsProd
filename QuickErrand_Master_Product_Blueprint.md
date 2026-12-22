# QuickErrand — Master Product Requirements & Engineering Blueprint

**Document type:** Product Requirements Document (PRD) + UX specification + technical architecture + operating playbook  
**Working product name:** QuickErrand (also referred to as “QuickErrands” conversationally; brand spelling to be finalized)  
**Version:** 1.0 — product-design baseline  
**Date:** 20 October 2026  
**Pilot geography:** Ahmadu Bello University (ABU), Samaru, Zaria, Kaduna State, Nigeria  
**Audience:** Founder, product/design team, developers, operations, vendor partners, runner partners and prospective collaborators  
**Status:** Proposed specification based on our discussions. Commercial rates, service boundaries, licenses, terms and vendor/rider agreements require field validation before launch. This document is retained as the detailed historical product blueprint; the current decisions addendum below and linked planning docs supersede conflicting release/navigation/wallet statements.

> **One-sentence product definition:** QuickErrand is a service-led campus commerce and errand platform where students discover approved providers, buy listed or quoted products, create standard-priced tasks, optionally choose a preferred runner, and receive scheduled or ASAP fulfillment—while vendors sell, runners deliver, and QuickErrand coordinates the transaction.

## Current decisions addendum — 22 October 2026

This addendum reconciles later approved product decisions with the original blueprint. It is a precedence note, not evidence of implementation or launch approval. The maintained planning sources are [MVP scope](docs/product/mvp-scope.md), [user flows](docs/product/user-flows.md), [architecture baseline](docs/architecture/architecture-baseline.md), [order workflows](docs/architecture/order-workflows.md), [decisions](docs/DECISIONS.md), and [roadmap](docs/operations/roadmap.md).

- **Service scope:** Six customer-facing services are planned: Food & Drinks, Groceries & Shops, Send Package, Custom Errand, Cooking Gas Refill, and Laundry & Dry Cleaning. Five are intended MVP scope, including Gas Refill behind a hard approval gate; Laundry is deferred. Earlier blueprint text classifying gas as later is superseded. Until the gate is satisfied, public ordering remains disabled; this may mean four enabled services at initial public launch.
- **Gas runner eligibility:** Runner signup may ask whether the applicant is interested in applying for gas collection/return work. Interest is not qualification. Ordinary runner approval does not make a runner eligible for gas; separate legal, transport, safety, training, insurance, partner, and operational approval is required. Station personnel perform refill; the delivery partner collects and returns the cylinder. No student/vehicle model is assumed authorized.
- **Wallet and navigation:** Buyer navigation is Home | Orders | Wallet | Messages | Profile. Runner navigation is Dashboard | Jobs | Wallet | Messages | Profile. Buyer Wallet first displays refund records/status; any QuickErrand credits remain disabled until the financial/legal/PSP model is approved. Runner Wallet displays separate earnings, tips and payout states. No commingled buyer/runner balance, unrestricted top-ups/transfers/withdrawals, or assumption that internal ledger balances are actual bank-held funds.
- **Technical status:** This blueprint is historical and does not describe what is built. Current build status: [docs/STATUS.md](docs/STATUS.md) (backend partially implemented, payments untested in production, payouts not built). No payment-provider contract, license, fee schedule, or public launch is implied. Pharmacy is out of scope; ABU Kongo is roadmap only.

Where this addendum is silent, the detailed service requirements and safety restrictions in the body remain applicable. Resolve any remaining conflict through [DECISIONS.md](docs/DECISIONS.md) before implementation.

---

## Table of contents

1. [Executive summary](#1-executive-summary)
2. [Vision, positioning and product principles](#2-vision-positioning-and-product-principles)
3. [Users, roles and permissions](#3-users-roles-and-permissions)
4. [Product scope and release boundaries](#4-product-scope-and-release-boundaries)
5. [Information architecture and global navigation](#5-information-architecture-and-global-navigation)
6. [Service-specific experiences](#6-service-specific-experiences)
7. [Core checkout and fulfillment flows](#7-core-checkout-and-fulfillment-flows)
8. [Runner discovery, dispatch and assignment](#8-runner-discovery-dispatch-and-assignment)
9. [Scheduling and time windows](#9-scheduling-and-time-windows)
10. [Pricing, tips, payments and settlement](#10-pricing-tips-payments-and-settlement)
11. [Vendor operations, chat and custom quotes](#11-vendor-operations-chat-and-custom-quotes)
12. [Order states, failure scenarios and recovery](#12-order-states-failure-scenarios-and-recovery)
13. [Detailed UX screen inventory](#13-detailed-ux-screen-inventory)
14. [Technical architecture and modules](#14-technical-architecture-and-modules)
15. [Core data model and integrity constraints](#15-core-data-model-and-integrity-constraints)
16. [Illustrative API and event contracts](#16-illustrative-api-and-event-contracts)
17. [Security, trust, safety and compliance](#17-security-trust-safety-and-compliance)
18. [Admin dashboard and operations](#18-admin-dashboard-and-operations)
19. [Quality assurance and acceptance criteria](#19-quality-assurance-and-acceptance-criteria)
20. [Launch, metrics and commercial validation](#20-launch-metrics-and-commercial-validation)
21. [Build roadmap and milestones](#21-build-roadmap-and-milestones)
22. [Risks, dependencies and open decisions](#22-risks-dependencies-and-open-decisions)
23. [Final reference journeys](#23-final-reference-journeys)

---

## 1. Executive summary

### 1.1 The opportunity

Students and people living or working around campuses frequently need food, provisions, errands, parcel movement and services without leaving hostels, classrooms or homes. Local businesses may have limited online catalogs and inconsistent order handling; independent students may be willing to earn by completing approved delivery jobs. QuickErrand brings both sides together in an intentionally campus-specific experience.

### 1.2 What QuickErrand **is**

- A **service-first discovery app**: the homepage leads with “Services,” universal search and a short list of nearby/popular stores.
- A **multi-vendor storefront marketplace**: food, restaurants, shawarma, ice cream, drinks, groceries, general shops and eligible service providers maintain their offerings.
- A **task platform**: buyers can send packages or create approved custom errands, ASAP or scheduled.
- A **runner fulfillment network**: verified runners accept assignments, collect already-purchased or authorized items and complete deliveries.
- A **coordination and payment layer**: the system confirms vendor availability, presents standard fees, verifies payment, records vendor settlement allocations and accounts for runner earnings.
- A **single identity with multiple capabilities**: a student may act as buyer and runner, switching modes from one account.

### 1.3 What QuickErrand is **not**

- Not a requirement that every errand use a listed vendor: non-shopping package/custom tasks can be created directly.
- Not a marketplace where students bargain for delivery fees: **the platform calculates prices**.
- Not a service where runners must finance buyers’ groceries with personal cash.
- Not an escrow provider or bank: payment custody/settlement must use an authorized provider under verified contractual arrangements.
- Not an unrestricted on-demand pharmacy, gas-cylinder transport, bill-payment or cash-handling service.

### 1.4 The defining user promise

**“Choose what you need, confirm the price and time, and QuickErrand coordinates the right provider and delivery partner.”**

### 1.5 The four operational actors

| Actor | Owns | Primary action |
|---|---|---|
| Buyer | Shopping decisions, delivery address, approvals and payment | Order/request and receive |
| Vendor or specialist provider | Catalog/quotes, price, stock, fulfillment and service quality | Accept and prepare/provide |
| Runner | Permitted transport, availability and execution | Accept, collect and deliver |
| QuickErrand operations | Platform rules, dispatch, trust, support and accounting | Orchestrate and resolve |

---

## 2. Vision, positioning and product principles

### 2.1 Vision

Become the most convenient, dependable way to purchase goods and arrange everyday services within a Nigerian campus community, starting with ABU Samaru and expanding to other campuses once local operational quality is proven.

### 2.2 Positioning

**A campus-native marketplace plus errand fulfillment**, not merely a food-delivery clone. Differentiators to validate include campus locations and landmarks, student buyer/runner accounts, services beyond restaurants, communication with vendors about unlisted inventory, optional preferred-runner choice, scheduled requests and transparent fixed system fees.

### 2.3 Product principles

1. **Service-first, not form-first.** Show the right flow for food, gas, laundry, parcels or errands; avoid one confusing universal form.
2. **Simple by default.** Automatic matching is preselected; choosing a runner or posting to available runners is optional.
3. **Vendors decide what they sell.** Only vendor/authorized staff can confirm stock and item prices or issue binding quotes.
4. **Runners deliver, not speculate.** A runner sees verified job details and earnings before acceptance; no unreimbursed shopping advances.
5. **No surprises at checkout.** Explain goods cost, delivery fee, service fees, tips, time window and cancellation rules.
6. **No premature journeys.** Don't dispatch a runner to a store before vendor confirmation and payment readiness except for a separately authorized paid verification job.
7. **Recover gracefully.** Vendor timeout, no runner, stale quote, failed payment and cancellations lead to clear next steps.
8. **Trust beats growth.** Verified identities, real stores, transaction records, privacy and human support are launch requirements.
9. **Build modularly.** Service-specific experiences share account, order, pricing, payment, chat, notifications and support infrastructure.
10. **Campus operations before geographic expansion.** Prove completion rates, repeat usage and unit economics in a small service area.

### 2.4 Naming convention

Use **QuickErrand** throughout code and product specs until a formal brand check is completed; use one public spelling consistently. Naming/trademark/domain availability has not been cleared by this document.

---

## 3. Users, roles and permissions

### 3.1 Buyer

- Authenticate with **Continue with Google** or **Continue with Email** (implementation may support passwordless email or securely managed email/password).
- Browse services/stores/products, ask about unlisted items, save addresses, add to cart, create tasks, schedule orders, pay, track, tip and request support.
- Save a valid delivery location to the user's profile automatically after first use, with clear consent and add/edit/delete controls.
- Access order history, invoices, refunds, chats and favorite/reorder items.

### 3.2 Runner

- Apply from the same user account as buyer; runner access is not granted automatically.
- Complete age/identity, contact, relevant campus-affiliation and permitted-transport verification, plus agreed terms and payout details.
- Toggle **Online / Offline**, choose permitted service types, receive jobs, accept/decline, navigate, verify pickup and delivery, view earnings and contact support.
- Switch between **Buyer Mode** and **Runner Mode** from Profile; role switch changes the home experience, not user identity.
- One runner cannot accept incompatible simultaneous assignments; admins may allow carefully validated batching later.

### 3.3 Vendor

- Authenticate using **Google** or **email/password** (staff can be invited by a verified business owner).
- Submit business information, supported service categories, location, contact details and approved settlement details.
- After approval, configure store branding, products/menus, variants/add-ons, opening hours for each weekday, order capacity and preparation times.
- Manually **Accept / Reject / Suggest Changes** for order requests; answer inquiries and issue structured product quotes.
- Manage **Open / Busy / Paused** states, staff permissions, earnings/settlement reports, refunds and support.

### 3.4 Super Admin and operational staff

- Approve/suspend users, runners, stores and specialist partners; set service areas, fees and timeouts.
- View order timeline, manage exceptions, issue controlled refunds, settle runner earnings and review disputes.
- Use least-privilege internal roles: Support Agent, Dispatch Operator, Finance Operator and Super Admin.
- Every sensitive admin action has an actor, reason, timestamp, target entity, before/after record and approval where necessary.

### 3.5 Role matrix

| Capability | Buyer | Verified runner | Vendor owner/staff | Operations |
|---|:---:|:---:|:---:|:---:|
| Browse and order | ✓ | ✓ in Buyer Mode | ✓ if also buyer | Limited/test |
| Accept delivery jobs | — | ✓ | — | Manual intervention only |
| Edit a store's prices | — | — | ✓ if authorized | Emergency moderation only |
| Confirm stock/issue vendor quotes | — | — | ✓ | No price fabrication |
| Set global fees and timeouts | — | — | — | ✓ with permission |
| Trigger refund/reassignment | Request only | Request only | Request only | ✓ under policy |
| See exact assigned delivery address | Own orders | Only when assigned and necessary | Only if relevant | Restricted/logged |

---

## 4. Product scope and release boundaries

### 4.1 Release 1: Core marketplace + campus tasks

**Must ship:**

- Buyer service-led home, search, location selection and saved places.
- Vendor directories, profiles, working hours, menus/catalogs, variants, add-ons, stock and Pause Orders.
- Cart, single-store checkout, vendor confirmation, Pickup and Delivery.
- Vendor chat, media attachments with limits, and structured quotes for unlisted products.
- Runner enrollment/verification, online availability, preferred/automatic/open-request assignment options.
- ASAP and basic scheduled orders; transparent fixed platform-generated fees.
- Registered-vendor payments and payment verification; runner earnings ledger; refunds and support tools.
- Package delivery and controlled custom errands **without unrestricted purchase/cash handling**.
- Pickup and delivery verification (codes), notifications, order status, rating and optional runner tipping.
- Operational dashboard with configurable seller acceptance timeout and delivery coverage.

### 4.2 Controlled pilots / conditional capabilities

- **Laundry:** start with a small number of registered laundry partners and a two-leg pickup/return job model.
- **Multi-vendor cart:** allow up to two compatible nearby stores with all vendors confirming before one checkout; activate when dispatch can reliably coordinate multiple pickups.
- **Runner-assisted availability verification:** separate paid verification job, not an unpaid pre-delivery trip.

### 4.3 Later releases

- In-app voice calling; live voice requires vendor/user privacy and abuse controls.
- Compliant gas refill ordering with licensed/authorized gas and transportation partners.
- Expanded shop-for-me tasks with approved merchant purchase and expense reconciliation.
- Advanced batching/route optimization, loyalty/subscriptions, recommendation engine, seller integrations.
- Any restricted pharmacy, financial bill-payment, cash-handling or highly regulated task: **independently assess and approve before enabling**.

### 4.4 Non-goals for first launch

- Platform-issued stored-value consumer wallet.
- User-selected or negotiated runner-fee bids.
- Open marketplace for unknown, unverified gas suppliers.
- Guaranteed exact-time delivery for every service.
- Full-city or 24/7 coverage without a proven local fleet.
- Complex cross-store refunds for unlimited merchants before validation.

---

## 5. Information architecture and global navigation

### 5.1 Buyer mobile home — final layout

1. **Header:** context-sensitive greeting, selected campus/service area and profile shortcut.
2. **Universal search:** search service, store, product and supported task intents from one field.
3. **Services:** compact, easy-to-tap cards; no oversized empty tiles.
4. **Nearby / Recommended Stores:** stores with valid coverage, Open/Busy state, cuisine/category, time estimate and optional reorder.
5. **Active order strip:** shows a running order with status and quick tracking link, when applicable.
6. **Bottom navigation:** **Home · Orders · Messages · Profile**. Runner earnings live in Runner Mode, not a buyer Wallet tab.

### 5.2 Service cards and destinations

| Homepage service | Primary destination | Core interaction |
|---|---|---|
| Food & Drinks | Vendor directory | Filter Restaurants, Shawarma, Ice Cream, Snacks, Drinks → menu → add-ons/cart |
| Groceries & Shops | Store directory | Browse products/variants, ask store for unlisted product, checkout |
| Laundry & Dry Cleaning | Service-provider directory | Choose laundry services, quantity, pickup/return dates and quote |
| Send Package | Dynamic request form | Pickup, drop-off, recipient, item/size, time, dispatch |
| Custom Errand | Dynamic request form | Task, description, locations, schedule, fixed service fee, dispatch |
| Cooking Gas Refill | Approved partner directory, **when enabled** | Cylinder specification, quantity in kg, provider approval and specialist delivery |

**Other approved services** can be exposed later via “See all,” remote configuration and permissions. Do not display unavailable/unsafe services as fully orderable; use an explicit **Coming Soon** or unavailable state.

### 5.3 Search rules

- Searching **“shawarma”** can show relevant products, then shawarma stores and the Food service.
- Searching **“laundry”** shows the Laundry service and eligible providers.
- Searching **“pick up my parcel”** suggests Send Package.
- No-results state offers **Ask a Store**, alternative spelling, nearby stores or Custom Errand only where appropriate.
- Location and store availability filters must be applied before promising checkout or delivery.

### 5.4 Consistent design system

- Clear primary action, stable typography, skeleton loading states, accessible contrast, 44px+ touch targets and descriptive errors.
- Use service-specific forms, but consistent address pickers, review screens, price-breakdowns, pay actions, order timeline, support and tips.
- Mobile: product customization in **bottom-sheet modal**; desktop: accessible modal dialog.
- Track keyboard, screen-reader, low-bandwidth and unreliable-network states from the start.

---

## 6. Service-specific experiences

### 6.1 Food & Drinks: complete restaurant experience

**Entry:** Services → Food & Drinks → cuisine filters → vendor card → restaurant detail.

**Vendor card should show:** name, cover/photo, verified flag if earned, Open/Busy/Closed/Paused, cuisine tags, estimated preparation, rating only when sufficient data, location or approximate distance, and whether Delivery/Pickup is available.

**Restaurant page:**

- Banner, name, address/area, operating status, opening hours, prep time, delivery eligibility and **Ask Store**.
- Menu sections: Rice, Swallow, Soup, Grills, Shawarma, Ice Cream, Drinks, Add-ons, etc. (actual taxonomy vendor-specific).
- Products with name, image, description, base price, stock state and quick Add.
- Vendor can publish variants and required/optional modifier groups per item.
- Floating/sticky cart summary with item count and subtotal.

**Food add-on modal example — MamaT Kitchen:**

1. Student taps **Add** on Jollof Rice.
2. If no configuration required, add immediately. If modifiers exist, open bottom sheet.
3. Show mandatory choice: e.g., portion **Small / Regular / Large**, single-select, with clear price differences.
4. Show optional add-on group: Chicken +₦X, Plantain +₦Y, Egg +₦Z, quantity/selection limits set by vendor.
5. Optional notes: “No pepper,” with an explicit caveat that requests are subject to vendor ability and not a guaranteed substitution.
6. Update the total as user changes options and quantity.
7. Require mandatory selections and enforce max/min choices server-side.
8. **Add to Cart** attaches an immutable cart-line snapshot of the chosen variant/modifiers at quoted prices.

**Food checkout:** store cart → Pickup/Delivery → ASAP or schedule if vendor supports → location → runner preference (for Delivery) → displayed final fee → send confirmation request → vendor confirms stock/prep → provisionally confirm rider capacity → payment → preparation → timed pickup → delivery PIN → rating/tip.

### 6.2 Groceries & Shops

- Entry: Services → Groceries & Shops → store listing → store page.
- Categories: provisions, packaged goods, beverages, toiletries, groceries, general essentials.
- Product variants: size, brand, flavor, packaging; unit pricing/quantity where applicable.
- Cart handles stock counts, per-order limits, substitution instructions and expiry of time-sensitive quotes.
- **Ask Store** prominent on each page; vendor can quote an item not in the public catalog.
- Vendor can save a frequently quoted item to the catalog later.
- Do not permit runners to change vendor prices, invent stock or spend personal funds on behalf of buyers.

### 6.3 Laundry & Dry Cleaning

**Entry:** Services → Laundry → providers → provider page → service selection.

**Buyer form:**

- Select service (Wash & Fold, Ironing, Dry Cleaning, etc.).
- Enter type/count of garments or bags and special instructions; final cost may be provider-confirmed if inspection is needed.
- Select pickup location/time window and return destination/time preferences.
- Provider confirms scope, price, capacity and estimated turnaround.
- Two-leg logistics: **Collection Assignment** → laundry provider receives items → **Return Assignment** after Ready for Return.
- Pickup runner and return runner may be different people; each delivery leg has separate earnings and proof of handover.
- Show line items: laundry charge + pickup fee + return-delivery fee + disclosed service charge + optional tip(s).
- Use itemized handover record, package tag, item count, optional photos and claims/dispute policy.

**Do not use a one-way food-order state machine unchanged for laundry.** The service order owns two distinct delivery jobs.

### 6.4 Send Package

**Entry:** Services → Send Package → request form (no store directory).

Required fields: pickup location/contact, drop-off location/contact, package type/description, size/weight band, fragile indicator, allowed-content acknowledgment, timing (ASAP/scheduled), assignment mode, recipient details and delivery instructions.

**Flow:** validate route/size/legal constraints → calculate standard fee → choose runner mode → secure payment under published policy → runner accepts → pickup code/photo as appropriate → in-transit tracking → recipient confirms PIN or approved alternative → payout/tip/rating.

No anonymous prohibited goods, risky cash transport or unsupervised high-value deliveries in MVP.

### 6.5 Custom Errand

**Entry:** Services → Custom Errand → task form directly.

Recommended fields:

- Clear task title and detailed instructions.
- One or more relevant locations and an optional recipient/contact.
- Task type: collect/drop off, non-purchase assistance, approved queue/visit, approved shopping via partner merchant (when enabled), other request for review.
- Attachment/photo where helpful; prohibited/restricted-content acknowledgment.
- ASAP or scheduled date + preferred service window; deadlines are estimates unless explicitly confirmed.
- **Runner mode:** Auto-Match (default), Choose Runner or Post to Available Runners.
- Price quote calculated by service/distance/expected duration/stops; **buyer cannot enter a proposed runner fee**.
- Review, payment, assignment, progress, proof, completion, tip and dispute.

For tasks requiring goods to be bought: partner must issue a formal item quote and product payment route; runners must not pre-finance purchases. If not supported, suggest an existing vendor storefront or explain that the purchase-task type is not yet available.

### 6.6 Cooking Gas Refill — gated specialist experience

**Not an ordinary student-runner job. Launch only after verifying legal, campus, supplier, personnel, transport and insurance requirements.**

**Entry once approved:** Services → Cooking Gas Refill → verified/authorized LPG partners → station detail.

**Form fields:**

- Station/provider name, price per kg or provider quotation, service coverage and availability.
- Service type: provider-permitted cylinder **collection/refill/return** or **exchange**, if supported.
- Quantity requested **per cylinder** in kg; number of cylinders; total requested kilograms calculated explicitly.
- Declared cylinder capacity, type/ownership, condition/inspection declaration and optional images.
- Safe collection and return location and preferred time window.
- Provider quote with product/refill charge, specialist transport charge, any exchange/cylinder cost, fees and tax treatment.

**Flow:** partner selection → cylinder/capacity details → requested kg + cylinder count → collection/return details → provider validation (capacity, condition, availability, safety) → final quoted amount → buyer approval/payment → qualified specialist transport and fulfillment → proof/receipt.

**Rules:** no automatic assumption that requested refill quantity is physically safe; provider must approve; don't automatically choose student runners for gas; don't permit public user-submitted unverified stations; reject unsupported cylinder conditions and routes. Platform account for specialist partner fulfillment separately from ordinary runner payout.

### 6.7 Pharmacy pickup, bill payment and queue services — restricted/gated

The historic prototype showed Pharmacy Pickup, Bill Payment and Queue Services. Retain these as **future service candidates** in the product backlog, not unrestricted MVP options. Their rollout requires rules for authorized providers, payment permissions, personal information, prohibited tasks and consumer protections. Never imply an independent student runner can dispense medication, move cash or perform regulated actions simply because they accepted a task.

## 7. Core checkout and fulfillment flows

### 7.1 Core store-order sequence (recommended)

**Vendor-first confirmation with buyer-controlled runner preference:**

1. Buyer opens service, vendor and product details; cart items include the chosen variants and add-ons.
2. Buyer chooses Pickup or Delivery and ASAP or schedule (when supported).
3. If Delivery: select saved destination; system estimates fee and eligible runner supply. Buyer chooses **Automatic (default)**, **Preferred Runner** or **Post to Available Runners**.
4. Buyer submits a **request for confirmation**, not yet a final paid order. The system snapshots cart, displays estimate and issues a short-lived quote/request ID.
5. Vendor reviews the specific items, current stock, modifications and fulfillment time, then **Accepts / Suggests Changes / Rejects**. Vendor may extend prep estimate; changes must be shown to the buyer.
6. For Delivery, the dispatch service verifies current capacity and may provisionally reserve/waitlist an eligible runner. A preferred runner can accept a **provisional invitation**, but is not dispatched yet. If no eligible runner exists, offer Pickup when allowed; do not charge a delivery fee for a nonexistent delivery.
7. Buyer reviews any updates, final vendor/item price, delivery charge, service fee and optional tip and proceeds to **Pay Now** before a deadline.
8. Payment provider authoritatively verifies success. The system atomically promotes the request to **Confirmed/Paid**, records vendor allocation and runner financial obligations, and sends receipts/notifications. Payment success is determined server-side, never by redirect alone.
9. Vendor prepares; dispatcher coordinates final runner assignment with readiness and the runner's confirmed availability. If the provisionally chosen runner became unavailable, rematch and notify as required.
10. Vendor marks **Ready**; runner is directed to the store, verifies pickup with an appropriate code and starts delivery.
11. Buyer/recipient supplies completion PIN (or approved recovery method), order becomes Delivered/Completed; tip and rating are offered if not already entered.
12. Payment ledgers and settlement jobs record actual vendor and runner payouts, processing fees, refunds and exceptions.

**Why this order matters:** vendor confirmation prevents paying for absent stock; provisional rider selection respects buyer preferences but doesn't waste rider travel; payment precedes preparation; dispatch occurs near readiness.

**Alternative for mature vendors:** later, stores may allow automatic stock-reserved acceptance for specifically marked items. This must not silently bypass stock/price validation or refund rules.

### 7.2 Pickup-only store flow

Browse → add to cart → **Pickup** → vendor confirms → pay → vendor prepares → buyer receives pickup ready notification → buyer personally collects via pickup code. **No runner assignment and no delivery fee.**

If the service has no runner capacity, offer Pickup only where the vendor/service genuinely allows self-collection; otherwise show “Delivery unavailable” and prevent checkout until restored. Never present Pickup for a service requiring specialist transport when it is not permitted.

### 7.3 Ask Store → custom product quote → cart

1. Buyer opens store chat and asks about an unlisted product, perhaps with a photo.
2. Vendor/staff responds, optionally uses **Send Product Quote**.
3. Quote includes vendor ID, product name/description, variant, quantity, unit price, photo if appropriate, fulfillment limitation and `expires_at`.
4. Buyer may **Add to Cart** while quote is valid; quote does not automatically guarantee stock for an unlimited period.
5. Checkout revalidates quote validity, quantity, vendor status and any stock reservation before finalizing.
6. After order submission, follow normal vendor confirmation/payment flow.
7. If quote changes or expires, show “Review updated price” or “Ask again”; never silently change checkout total.

**Important:** Free-text chat messages and voice conversations are not financial authorization. Only a structured, versioned quote can modify an order price.

### 7.4 Standalone package/custom-task flow

Choose service → enter approved task specifics → location/route checks → ASAP/schedule → runner method → system quotes a fixed fee → buyer reviews/payments authorized or collected using approved gateway flow → match and accept → execute → handover proof → confirm → ledger/tip.

For unaccepted prepaid tasks, expiry triggers the disclosed cancellation/refund process. Where the gateway supports authorization and delayed capture appropriately, authorization may precede runner acceptance and capture follows acceptance; otherwise verified upfront payment with automatic refund/reversal procedures may be used. This choice must be validated against PSP capabilities and fees.

### 7.5 Multi-vendor cart (controlled scope)

**UI:** buyer can add food/products from two eligible nearby vendors and complete one checkout. Each vendor has a separate **suborder** under one parent order.

**All-or-review approach:**

1. Split cart into vendor-specific suborders; calculate separate totals and compatibility of delivery route/times.
2. Ask each vendor to confirm; no single combined payment yet.
3. If both confirm, compute unified checkout and decide one compatible multi-stop run versus separate courier jobs.
4. If one rejects/times out, return the buyer to an updated cart with accepted items and ask for consent. Do **not** silently charge only a subset.
5. On payment verification, allocate funds by vendor; create appropriate delivery job(s).
6. Track per-vendor preparation and pickup events under a parent status summary.
7. Refunds, cancellations and disputes apply to affected suborders; rider fees are adjusted under documented rules.

**MVP guardrails:** at most two stores, within configured separation/distance, with compatible prep windows, manageable package capacity and coordinated dispatch; otherwise suggest separate orders. Do not promise one rider if routing cannot meet food quality or timing requirements.

---

## 8. Runner discovery, dispatch and assignment

### 8.1 Three supported selection modes

| Mode | Buyer experience | Dispatch behavior |
|---|---|---|
| `AUTO_MATCH` **(default)** | “Find a Runner for Me” | System offers task to appropriate runner(s) using eligibility/ranking |
| `PREFERRED_RUNNER` | Buyer browses eligible approximate-nearby runners, selects one | Provisional offer to chosen runner; if declined/expired, request consent to fallback or use chosen fallback setting |
| `OPEN_REQUEST` | Buyer taps “Post to Available Runners” | Broadcast to a bounded pool; first **eligible atomic acceptance** wins, all other offers close |

All three methods use **the same calculated standard fee for the same underlying service and route**. No buyer-entered runner bid, negotiation or arbitrary hidden commission.

### 8.2 Showing nearby runners

- Base discovery on **distance/travel time to pickup point** (store or task origin), not only proximity to the buyer.
- Filter verified, online, location-fresh, currently eligible, permitted transport, weight/size capability, schedule-compatible and not over capacity.
- Display approximate pickup proximity, verified/availability status, supported mode, historical rating when meaningful and completed jobs. Avoid disclosing precise live coordinates or sensitive identity data before assignment.
- For unconfirmed future orders, show *availability estimates*, never guarantee a specific runner.
- If no runner capacity exists, disable delivery choice for that route; offer Pickup if eligible.

### 8.3 Dispatch state sequence

`UNASSIGNED → OFFERED → PROVISIONALLY_ACCEPTED → ASSIGNED → EN_ROUTE_TO_PICKUP → ARRIVED_AT_PICKUP → PICKED_UP → EN_ROUTE_TO_DROPOFF → DELIVERED`

Side branches: `OFFER_EXPIRED`, `DECLINED`, `CANCELLED`, `FAILED_PICKUP`, `FAILED_DELIVERY`, `REASSIGNING`.

The provisional acceptance is a temporary willingness/reservation, **not an instruction to start travelling**. Runner movement starts only after the assignment is confirmed with an expected pickup time.

### 8.4 Matching inputs

Required: service eligibility, runner verification, active status, transport allowed, location freshness, store/pickup location, package requirements, active job capacity and fee.

Optional ranking inputs: ETA, reliability, runner choice preference, existing route fit, vendor-ready estimate and fairness/workload balance.

**Illustrative matching score (tune from actual pilot data):**

```text
score = w1 * estimated_minutes_to_pickup
      + w2 * active_workload_penalty
      + w3 * late_completion_risk
      + w4 * transport_mismatch_penalty
      - w5 * preferred_runner_bonus
```

Hard eligibility checks come **before** scoring. No predictive model is necessary for the MVP.

### 8.5 Critical concurrency rules

- `accept_assignment(offer_id, runner_id)` must run in one transaction with row locking or equivalent compare-and-swap conditions.
- Enforce unique active winner per delivery job using database constraints/state validation.
- Acceptance of a stale offer fails gracefully with “Job already taken.”
- Runner earnings quote is versioned; acceptance binds the correct fee snapshot.
- Expired reservations cannot be revived by delayed messages or callbacks.
- Dispatch retries must be idempotent (unique job+attempt identifier).

### 8.6 Runner cancellation/reassignment

Before travel: immediately rematch with a new eligible runner; no unsupported penalty promises. After pickup: safety-critical exception; support takes over, tracks custody of items and coordinates approved handoff/recovery. Notify buyer and vendor. Do not automatically mark delivered or pay for failed jobs.

### 8.7 Runner-assisted stock verification (optional pilot)

The buyer opts into **a distinct, separately priced verification job** to send a runner to a vendor that cannot confirm digitally. Its agreed verification fee compensates an eligible runner even if the shopper later declines the purchase, provided the verification was legitimately completed. Vendor or authorized staff still confirms final product price; runner cannot fabricate vendor acceptance.

---

## 9. Scheduling and time windows

### 9.1 Schedule choices

- **ASAP:** earliest realistic fulfillment under current vendor, route and runner capacity.
- **Schedule for Later:** choose date and preferred service window; don't imply guaranteed exact-minute arrival.
- For a buyer selecting “2 PM,” represent a disclosed pickup or delivery window (e.g. 2:00–2:30 PM) subject to service feasibility and confirmed capacity.
- Store all server times in UTC, render in `Africa/Lagos` for Nigerian users and make timezone explicit in appointment metadata.

### 9.2 Service-aware scheduling

| Service | What is scheduled | Precondition |
|---|---|---|
| Restaurant | Requested ready/delivery window | Vendor open, accepts scheduled prep, runner coverage |
| Groceries | Fulfillment/pickup window | Shop open and stock verified near fulfillment |
| Package | Pickup window | Runner capacity and route allowed |
| Custom Errand | Start/service window | Duration and task eligibility checked |
| Laundry | Collection AND later return windows | Provider confirms turnaround/capacity |
| Gas | Partner-approved service appointment | Licensed specialist availability and safety check |

### 9.3 Scheduled order lifecycle

1. Buyer selects window, vendor/service confirms it, buyer receives all charges and policy.
2. Payment authorization/charge occurs under the clearly disclosed schedule policy; do not promise indefinite card holds.
3. Create a `scheduled_job` and, where supported, an advance runner reservation.
4. Before the window, revalidate vendor availability, task details, payment status and runner participation.
5. Trigger dispatch at calculated lead time, **not hours early**.
6. If runner cancels or stock becomes unavailable, offer rematch/requote/reschedule/cancel before the deadline.
7. Notify buyer of confirmed slot, upcoming service, dispatch and changed timing.

Suggested configuration variables: minimum booking lead time, latest booking horizon, vendor scheduling cutoff, reminder offsets, runner re-confirmation buffer, grace period and cancellation cutoff. Start conservative and tune with observed performance.

---

## 10. Pricing, tips, payments and settlement

### 10.1 Principle: standard, platform-calculated fees

**The buyer never sets or proposes the runner fee.** Super Admin sets pricing policies; QuickErrand calculates a transparent quote per service, geography, distance, stops, handling requirements and time/duration.

An illustrative formula (not a validated tariff):

```text
standard_service_fee =
    base_fee(service_type, service_zone, transport_mode)
  + chargeable_distance_km * approved_distance_rate
  + approved_extra_stop_charge
  + approved_size_or_handling_charge
  + approved_time_or_wait_charge

runner_payout = max(minimum_runner_payout, service_fee - platform_delivery_margin)

checkout_total = vendor_goods_or_service_total
               + delivery_or_errand_fee
               + disclosed_platform_service_fee
               + optional_tip
               + applicable_other_disclosed_charges
               - valid_discount
```

**Constraints:** fee calculation never silently creates a negative platform margin; if the runner minimum exceeds the candidate fee, the policy must adjust the quote or mark the trip unavailable. Geographic distances/ETAs must be calculated from actual supported map/location data; avoid fictional fees shown as live prices.

### 10.2 Service-specific fee logic

- Restaurant/store: base + pickup-to-dropoff distance, permitted handling/extra stops.
- Multi-store: delivery legs/stops plus potential multi-stop surcharge; one rider is not automatically cheaper.
- Package: distance, weight/size band, fragile/handling features within policy.
- Custom errand: base + distance + estimated task duration + approved extra stops; if task scope changes, buyer approves a revised quote.
- Laundry: pickup job + return job (separately costed) and provider cleaning service.
- Gas: **specialist partner quote** for transport and refill; separate from ordinary runner tariff.
- Runner-assisted verification: separate paid visit fee plus optional later delivery fee.

### 10.3 Runner tips

- Optional **at checkout** and **after confirmed delivery**.
- Suggested tip buttons: no tip, ₦100, ₦200, ₦500 and Custom (illustrative, Admin-configurable).
- Default is **no tip**; never auto-select a nonzero value or pressure buyers.
- Tip amount is recorded separately from goods, delivery and platform fees.
- **100% of the tip amount is due to the runner**, excluding no hidden platform commission; payment fees associated with this promise must be accounted for by the platform or the policy transparently updated.
- If a tip already exists, the completion screen should show it and label any new payment **Additional tip**.
- If order is cancelled/not delivered, apply disclosed tip refund/void policies; don't tip a nonexistent assignment.
- Tip does not increase acceptance priority or guarantee fulfillment and is not visible as a coercive acceptance incentive.

### 10.4 Payment model

**Buyer pays within QuickErrand, with merchant settlement directed to a verified vendor account using PSP-supported split/subaccount capabilities where approved.** Runners receive earned delivery payouts under a separate recorded payout workflow.

Do **not** treat a payment split as an escrow arrangement, or claim that a successful transaction means the bank has instantly settled the vendor. Settlement schedules and reversals are determined by provider contracts and banking rails.

**States to separate:**

- `payment_intent` creation / gateway transaction reference;
- payment `PENDING`, `AUTHORIZED` where supported, `PAID`, `FAILED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED`, `PARTIALLY_REFUNDED`, `CHARGEBACK`;
- vendor settlement `PENDING`, `PROCESSING`, `SETTLED`, `FAILED`;
- runner earning `PENDING`, `EARNED`, `PAYABLE`, `PAID`, `ADJUSTED`.

A vendor sees order payment confirmed after **authoritative verification**, not merely when a buyer clicks a button or uploads a screenshot.

### 10.5 Financial example — **fictional illustrative numbers**

| Component | Example |
|---|---:|
| Vendor items | ₦4,000 |
| Delivery fee | ₦700 |
| Service fee | ₦100 |
| Optional tip | ₦200 |
| **Buyer total** | **₦5,000** |
| Vendor allocation | ₦4,000 before applicable disclosed seller commission/processing rules |
| Runner base earnings | ₦600 |
| Runner tip | ₦200 |
| QuickErrand gross revenue | ₦200 before payment costs, operational expenses, refunds and taxes |

This example assumes QuickErrand retains ₦100 of the delivery fee plus the ₦100 service fee; the runner gets the other ₦600 plus the full ₦200 tip. These are not researched ABU tariffs or an approved pricing policy.

### 10.6 Reconciliation

Implement an append-only ledger or equivalent immutable financial journal. Reconcile:

1. Expected checkout amount vs gateway verified amount.
2. Each vendor/suborder allocation vs PSP split records and actual settlement.
3. Runner earnings/tip liability vs payouts and bank/provider results.
4. Refunds, chargebacks, manual credits, cancellations and provider fees.

Run regular reconciliation jobs and surface discrepancies to Finance Ops. Never edit historical transactions to conceal differences; post offsetting adjustments with reason and audit trail.

### 10.7 Refunds and cancellation principles

- Before payment: cancel quote/reservation with no payment to refund.
- Paid but vendor unable to fulfill: refund affected goods and appropriate fees subject to published policy.
- Runner failure before pickup: rematch; if unavailable, offer Pickup with delivery-fee adjustment or cancel/refund.
- Partial multi-store cancel: clearly calculate the vendor portion, adjusted delivery fee, discount allocation and tip eligibility.
- Delayed/failed delivery after pickup: support-led case considering perishable goods, returnability, loss and fault; do not automatically blame runner or buyer.
- Customer-visible refunds show amount, destination, transaction reference and **status**, never an unsupported exact bank settlement guarantee.

---

## 11. Vendor operations, chat and custom quotes

### 11.1 Onboarding and approval

`APPLIED → DOCUMENTS_PENDING → UNDER_REVIEW → APPROVED / REJECTED / SUSPENDED`

Vendor application: business/store identity, owner and authorized staff, phone/email, accurate physical location, service category, hours, required business verification and verified payout account. Specialist categories require separate evidence and approval.

### 11.2 Store presence

- Weekly hours per day, holidays/temporary closures, service zones and prep times.
- Live status derived from hours plus a manual pause and an operational busy flag.
- **Open** means vendor is currently able to receive requests; does not guarantee every product is in stock.
- **Busy** expands prep estimate or throttles order capacity; **Paused** blocks new checkout but doesn't abandon already-confirmed orders.
- Storefront is searchable only after approval; delisted/suspended stores cannot receive new orders.

### 11.3 Vendor order inbox

For each request: item list/modifiers, buyer alias, requested fulfillment window, delivery vs Pickup, quoted total, notes, acceptance timer and actions:

- **Accept:** confirms availability, preparation estimate and items/price as sent.
- **Suggest Changes:** sends explicit revised quantity/price/alternative with buyer-approval requirement; old quote superseded.
- **Reject:** records reason, notifies buyer and closes the quote.

**No silent automatic order acceptance.** The Super Admin configures timeouts; any future auto-accept is opt-in and limited to validated inventory and capacity rules.

### 11.4 Chat and in-app calls

**MVP chat:** buyer↔vendor inquiry thread, order-linked buyer↔vendor thread, order-linked buyer↔assigned-runner messaging when relevant, push/email notifications as appropriate, image attachments subject to validation, quick replies and block/report controls.

**Phase 2:** in-app voice calling (provider opt-in, availability, call time limits, privacy, anti-harassment and abuse logs). Avoid exposing personal phone numbers by default.

### 11.5 Custom quote integrity

Store product quotes as structured records: `quote_id`, `vendor_id`, `buyer_id`, optional `conversation_id`, product title, SKU (optional), modifiers, quantity, unit price, currency, availability claim, expiry, version, status and creation actor. A quote is actionable only if issued by a vendor/staff identity authorized for that store.

On checkout: lock/validate quote, store final accepted quote snapshot, require explicit buyer consent for price changes and reject expired/stale versions.

---

## 12. Order states, failure scenarios and recovery

### 12.1 Standard store-order state model

```text
DRAFT_CART
  → REQUESTED_VENDOR_CONFIRMATION
  → (VENDOR_ACCEPTED | CHANGE_PROPOSED | VENDOR_REJECTED | EXPIRED)
  → (BUYER_REVIEW_REQUIRED if change proposed)
  → DELIVERY_ELIGIBILITY_CONFIRMED  [or PICKUP selected]
  → PAYMENT_PENDING
  → PAID_CONFIRMED
  → PREPARING
  → READY_FOR_PICKUP
  → PICKED_UP_BY_RUNNER / COLLECTED_BY_BUYER
  → IN_TRANSIT              [delivery only]
  → DELIVERED / PICKED_UP
  → COMPLETED
```

Branches: `PAYMENT_FAILED`, `PAYMENT_EXPIRED`, `CANCELLED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `FULFILLMENT_EXCEPTION`, `DISPUTED`.

**Do not compress payment, vendor acceptance, runner assignment and delivery into one overloaded status.** They evolve independently and need dedicated histories.

### 12.2 Failure and recovery matrix

| Scenario | Customer experience | System/operations handling |
|---|---|---|
| Vendor closed or paused | “Currently unavailable” | Block new paid requests |
| Product missing | Vendor suggests change | Buyer approves new quote or cancels |
| Vendor response timeout | “Store hasn't confirmed” | Expire request; release reservations; Admin-configured timeout |
| Buyer doesn't approve changes | No silent charge | Expire pending revised quote |
| Preferred runner declines | “Choose another or auto-match” | End provisional offer; reroute |
| No runners available | Offer valid Pickup where possible | Prevent nonexistent delivery checkout |
| Open-post accepted by two runners nearly simultaneously | One successful assignment | Atomic DB winner, losers notified |
| Payment failed | Retry safely | Gateway verification; no preparation; idempotent retries |
| Payment succeeded but client timed out | Show verified order state after refresh | Reconcile gateway/webhook; no duplicate charges |
| Vendor cancels after payment | Refund/resolution options | Trace settlement and adjust ledger |
| Runner cancels before pickup | Reassignment status | Rematch, update ETA; fee/refund policy if failure |
| Runner cancels after pickup | Human support and tracking | Secure custody, handoff/return protocol |
| Buyer unreachable | Attempt contact, wait policy | Timestamp, attempts, support resolution |
| Scheduled runner unavailable | Alert ahead; suggest alternatives | Reconfirm, rematch or cancel according to policy |
| Multi-vendor one store rejects | Updated cart approval | Recalculate total before payment |
| Quote expired | “Ask for updated price” | Prevent stale checkout |
| Duplicate payment webhook | No visible duplicate charge/order | Idempotency and ledger uniqueness |
| Tip submitted twice | Prevent unintended repeat | Unique payment intent and client confirmation |
| Gas partner fails safety checks | Cannot proceed | No specialist dispatch/payment until re-quoted or canceled |

### 12.3 Timeouts and reminders

Super Admin-configurable per service/zone: vendor order-acceptance deadline, quote expiry, runner offer TTL, payment expiry, scheduled reconfirmation and pickup waiting rules. Ensure timers operate in background jobs with idempotent handlers and durable scheduling, not browser-only timers.

---

## 13. Detailed UX screen inventory

### 13.1 Buyer app / PWA

| Screen | Key components | Primary action |
|---|---|---|
| Welcome / Auth | Google, Email, terms | Sign in |
| Select Campus / Location | Supported zones, map/landmarks | Confirm service area |
| Home | Greeting, search, Services, nearby stores, active order | Select a service/store |
| All Services | Availability and service explanation | Open service |
| Search Results | Stores, products, services, filters | Open result |
| Vendor Directory | Open/busy states, category filters | Choose store |
| Vendor Details | Menu/catalog, hours, Ask Store | Browse/add |
| Product Bottom Sheet | Required modifiers, extras, quantity, notes, live total | Add to cart |
| Cart | Items grouped by vendor, edit/remove, subtotals | Continue |
| Fulfillment | Delivery/Pickup, address, ASAP/schedule | Choose options |
| Runner Choice | Auto, preferred runner, open post | Confirm preference |
| Order Review | Breakdown, estimated time, final policies | Request confirmation |
| Awaiting Confirmation | Vendor/runner status, expiry | Wait/edit/cancel |
| Payment | Final price, provider checkout | Pay securely |
| Tracking | Timeline, ETA estimate, support/chat | Monitor fulfillment |
| Completion | Receipt, rating, optional tip | Finish |
| Orders | Active, past, scheduled, canceled/refunded | Open details |
| Messages | Vendor inquiries, order chats | Communicate |
| Ask Store / Quote | Chat, pictures, structured vendor quote | Add quoted item |
| Saved Addresses | Hostels, gates, landmarks, map; add/edit/delete | Manage locations |
| Send Package | Dynamic pickup/dropoff/recipient form | Review request |
| Custom Errand | Task details, ASAP/schedule, attachments | Review request |
| Laundry Booking | Provider, services, pickup/return | Review request |
| Gas Booking (later) | Verified partner, cylinder/quantity, safety review | Request provider quote |
| Profile | Personal data, Buyer/Runner mode switch, support | Manage account |
| Notifications | All actionable system events | Open related item |
| Dispute / Help | Reason, photos, order details, support | Submit case |

### 13.2 Runner app

Onboarding/verification; availability toggle; nearby job feed; job details (earnings, pickup area, recipient area, package requirements, timing); job accept/decline; provisional assignment; active task timeline; pickup QR/PIN or equivalent; navigation; delivery PIN; failed-delivery workflow; history; earnings and bank payout; tip history; support; settings/allowed service categories.

### 13.3 Vendor dashboard

Signup/verification; store branding; hours/holidays/pause; menu and modifier builder; product/stock; orders inbox; accept/change/reject; preparation timing; ready handover; chat/inquiries; quote creation; staff access; sales/settlement records; dispute tickets; analytics; account settings.

### 13.4 Super Admin dashboard

Operations overview; store/runner verification; service toggles; geographic zones; fees and minimum payout; configurable vendor/rider timers; live dispatch board; scheduled orders; payments/settlements/reconciliation; refunds/disputes; tip adjustments; announcements; role-based staff access; audit log; operational analytics.

### 13.5 Navigation consistency and empty states

- Every service-specific form uses familiar progress feedback: **Details → Time & Location → Fulfillment → Review → Confirm/Pay** (steps may collapse for simple tasks).
- “No vendor available”: show closure and alternative stores/other services.
- “No runner available”: show Pickup where valid, later time, or ask for notification when service resumes (opt-in).
- “Not supported here”: explain exact zone/service limitation without implying checkout is possible.
- “Network interrupted”: preserve draft locally when feasible; don't create duplicates after retry.
- Display fees and final quote *before* final payment action; never rely on hidden charges.

## 14. Technical architecture and modules

### 14.1 Architectural approach

**Recommended:** a **modular monolith** with well-defined domains and asynchronous job processing, not microservices on day one. It minimizes deployment complexity for a solo or small team while leaving clear extraction boundaries later.

**Proposed stack (replace if team capability suggests equivalent tools):**

| Layer | Suggestion | Reason |
|---|---|---|
| Buyer/vendor/admin web | Next.js + TypeScript + Tailwind | Fast iteration, mobile-responsive, PWA-friendly |
| Runner mobile | React Native / Expo (Android prioritized for field pilot) | Better push/background/location tooling than a browser for active runners |
| Backend | NestJS + TypeScript | Modular services, validation, guards, queue integration |
| Persistence | PostgreSQL | Transactional integrity and rich relational queries |
| Geospatial | PostGIS | Delivery zones, proximity and location queries |
| Cache / queues | Redis + BullMQ | Expirations, reminders, offers, asynchronous integrations |
| Live updates | WebSocket/Socket.IO or managed realtime | Order and dispatch events; fallback polling |
| Payments | Nigerian PSP with documented marketplace/split functionality | Merchant allocation and payment verification |
| Storage | Private S3-compatible object storage | Menu photos, attachments and proof images |
| Push notifications | FCM/APNs as appropriate | Runner/customer/vendor alerts |
| Observability | Central logs, tracing, error monitoring, metrics | Faster incident diagnosis |

**Do not choose technologies solely by popularity.** Confirm support, costs, payment-provider terms, connectivity, offline tolerance and team experience during technical discovery.

### 14.2 Logical architecture

```text
BUYER PWA / VENDOR WEB / RUNNER APP / ADMIN WEB
                       |
                AUTH + API LAYER
                       |
  +--------------------+---------------------+
  |                    |                     |
Identity/RBAC    Catalog/Quotes         Order/Cart
  |                    |                     |
  +--------------------+---------------------+
                       |
               Checkout Orchestrator
                       |
    +------------------+-------------------+
    |                  |                   |
Vendor Confirm     Pricing/Dispatch     Payment/Ledger
    |                  |                   |
    +------------------+-------------------+
                       |
           Scheduling / Notifications
                       |
       PostgreSQL/PostGIS + Redis/Queue
                       |
     PSP / Maps / Storage / Push / Email/SMS
```

### 14.3 Bounded modules

1. **Identity:** login, sessions, account roles, staff permissions, identity/runner verification.
2. **Locations:** campus polygons, approved service zones, address book, geocoding, route estimates and runner presence.
3. **Vendor:** store onboarding, hours, moderation, inventory, products, variants, modifiers, preparation rules.
4. **Catalog/Search:** service taxonomy, vendor/product discovery, full-text search and filters.
5. **Messaging/Quotes:** conversations, attachments, moderation, authorized quote creation/expiry.
6. **Cart/Checkout:** multi-vendor grouping, cart price snapshots, quote validation, promo/fee lines.
7. **Orders:** parent/suborders, vendor requests, lifecycle transitions and cancellation cases.
8. **Tasks:** standalone package/custom tasks and service-specific details.
9. **Dispatch:** runner eligibility, presence, offers, acceptance, reservations, reassignment, handover.
10. **Pricing:** rate cards, distance/time brackets, minimum payouts and adjustment versioning.
11. **Scheduling:** appointment windows, reminder/reconfirmation jobs and booking limits.
12. **Payments/Finance:** intents, webhook verification, splits, refunds, ledger, runner earnings and payouts.
13. **Notifications:** real-time, push, email/SMS fallback and event templates.
14. **Support/Trust:** reports, disputes, evidence, anti-abuse and moderation.
15. **Analytics/Audit:** business events, conversion, dispatch health, admin actions.
16. **Specialist Services:** laundry legs; gas partner/cylinder module; gated future service adapters.

### 14.4 Reliability fundamentals

- **Database as source of truth**, not push notifications or ephemeral cache.
- Business-critical transitions in transactions with concurrency checks.
- Asynchronous events use an **outbox pattern** or another reliable publish-after-commit design, especially for payment and dispatch side effects.
- Gateway webhook handlers verify authenticity, store the raw-event reference securely, acknowledge quickly and process idempotently.
- Background expiry jobs check current state before moving it; job duplication must be harmless.
- API requests that create monetary obligations include an idempotency key and user/resource authorization checks.
- Payment status and webhook race conditions have reconciliation jobs.
- If realtime fails, clients use controlled polling and refresh from API.
- Retry handling uses exponential backoff, dead-letter queues and operator alerting.
- Feature flags allow disabling a risky service or assignment mode without redeployment.

### 14.5 Mobile and location behavior

- Buyers select **human-meaningful campus places** (hostels, gates, buildings, vendor landmarks) with optional map pin and written directions.
- Geocoding alone may be inaccurate; verify route coverage on actual campus paths and local constraints.
- Runner GPS presence is opt-in, limited to active availability/jobs, timestamped, and treated as stale when old.
- Only track and reveal precision necessary to operate a task, with access controls and retention limits.
- Offline recovery: display last confirmed order state, queue safe non-financial drafts, retry idempotently; never assume a payment/acceptance succeeded while offline.

---

## 15. Core data model and integrity constraints

The following is a **logical relational schema**, not a final migration specification. Exact SQL column types, encryption/storage patterns, composite keys and indexes should be decided during implementation.

### 15.1 Identity and access

```text
users(id, display_name, email, phone, status, created_at, updated_at)
identities(id, user_id, provider, provider_subject, credential_metadata)
user_roles(user_id, role, granted_at, status)     // BUYER, RUNNER, VENDOR_OWNER, STAFF, ADMIN
runner_profiles(id, user_id, verification_status, permitted_transport,
                payout_account_ref, trust_tier, completed_count)
runner_verifications(id, runner_id, document_ref, verification_type, status, reviewed_by)
runner_presence(runner_id, online_status, last_seen_at, approximate_location,
                precise_location_encrypted_ref, capacity, version)
admin_staff_permissions(id, user_id, permission, scope, granted_by)
```

### 15.2 Campus and location

```text
campuses(id, name, timezone, status)
service_zones(id, campus_id, boundary_geometry, permitted_modes, status)
places(id, campus_id, category, public_name, point_geometry, directions_hint)
user_addresses(id, user_id, campus_id, label, place_id, point_geometry,
               directions, is_default, archived_at)
```

Index active runner/vendor geospatial points with appropriate PostGIS indexes. Do not retain precise runner historical tracks indefinitely without a defined operational/legal basis.

### 15.3 Vendor and catalog

```text
vendors(id, owner_user_id, business_name, status, service_type,
        verification_status, settlement_account_ref)
stores(id, vendor_id, campus_id, service_zone_id, name, slug, location,
       busy_state, pause_new_orders, base_prep_minutes, status)
store_staff(id, store_id, user_id, role, status)
store_hours(id, store_id, weekday, opens_at, closes_at, special_date_override)
products(id, store_id, name, category_id, description, base_price,
         sku, image_ref, active, stock_policy, stock_quantity, version)
product_variant_groups(id, product_id, name, min_select, max_select, required)
product_options(id, variant_group_id, name, price_delta, active, max_qty)
store_service_capabilities(store_id, pickup_enabled, delivery_enabled,
                           scheduled_enabled, inquiry_enabled)
```

Use money in **integer minor currency units**, with explicit `currency` (e.g. NGN); never use binary floating-point for financial calculations.

### 15.4 Chat and quoted items

```text
conversations(id, buyer_id, store_id, order_id_nullable, status)
messages(id, conversation_id, sender_id, kind, body, attachment_ref, created_at)
product_quotes(id, store_id, buyer_id, conversation_id, product_snapshot,
               unit_price_minor, quantity, currency, version, expires_at,
               issuer_user_id, status)
```

### 15.5 Carts, orders and task details

```text
carts(id, buyer_id, campus_id, status, updated_at)
cart_lines(id, cart_id, store_id_nullable, product_id_nullable,
           quote_id_nullable, quantity, modifier_snapshot, unit_price_minor)
orders(id, buyer_id, campus_id, order_kind, timing_mode,
       scheduled_window_start, scheduled_window_end, status, currency,
       goods_total_minor, delivery_total_minor, service_fee_minor,
       tip_total_minor, grand_total_minor, quote_version,
       confirmed_at, created_at)
suborders(id, order_id, store_id, vendor_confirmation_status,
          prep_estimate_minutes, status, vendor_goods_total_minor)
order_lines(id, suborder_id, product_snapshot, variant_snapshot,
            quantity, unit_price_minor, line_total_minor)
custom_tasks(id, order_id, task_category, title, instructions,
             purchase_required, approved_budget_minor_nullable,
             task_details_json, safety_class)
package_details(id, order_id, declared_content_category, weight_band,
                package_size, recipient_ref, fragile_flag)
laundry_jobs(id, order_id, provider_store_id, service_snapshot,
             item_count, return_window_start, return_window_end, status)
gas_requests(id, order_id, authorized_provider_id, service_type,
             requested_kg_per_cylinder, cylinder_count,
             declared_capacity, cylinder_type, safety_review_status)
```

Service-specific records should store typed fields for important queryable constraints; do not dump everything into opaque JSON.

### 15.6 Dispatch and scheduling

```text
delivery_jobs(id, order_id, suborder_id_nullable, job_type, pickup_location_id,
              dropoff_location_id, scheduled_window_start, scheduled_window_end,
              status, runner_id_nullable, fee_quote_id, version)
runner_offers(id, delivery_job_id, runner_id, status, offered_at,
              expires_at, accepted_at_nullable, attempt_number)
assignment_events(id, delivery_job_id, actor_id, event_type,
                  occurred_at, metadata)
handover_proofs(id, delivery_job_id, proof_type, proof_hash,
                attachment_ref, confirmed_by, occurred_at)
scheduled_jobs(id, related_order_id, job_type, execute_at, status, retry_count)
```

**Important:** separate a multi-stop delivery route from its store pickup legs. A future `routes` and `route_stops` table may coordinate batching, while preserving one job's custody and financial history.

### 15.7 Prices and finance

```text
pricing_policies(id, campus_id, service_type, transport_mode, base_fee_minor,
                 distance_rate_minor, min_runner_payout_minor,
                 effective_from, version, active)
fee_quotes(id, order_or_job_ref, policy_version, route_snapshot,
           fare_breakdown, total_minor, expires_at, status)
payment_intents(id, order_id, provider, external_reference,
                amount_minor, currency, status, idempotency_key)
payment_events(id, payment_intent_id, external_event_id,
               event_type, verified_at, payload_hash)
ledger_accounts(id, owner_type, owner_id, account_type, currency)
ledger_entries(id, transaction_id, account_id, direction,
               amount_minor, currency, occurred_at, reason)
vendor_allocations(id, suborder_id, vendor_id, expected_minor,
                   settlement_status, provider_settlement_ref)
runner_earnings(id, runner_id, delivery_job_id, base_earning_minor,
                tip_earning_minor, status, payout_batch_id_nullable)
tips(id, order_id, delivery_job_id, buyer_id, runner_id,
     payment_intent_id, amount_minor, status)
refunds(id, order_id, payment_intent_id, amount_minor, reason,
        provider_ref, status)
payouts(id, payee_type, payee_id, amount_minor, provider_ref, status)
```

Prefer an accounting model that enforces debits equal credits per posted transaction, includes unique gateway references and supports reversals through separate journal entries.

### 15.8 Trust, communication and observability

```text
notifications(id, user_id, template_key, related_entity, channel,
              send_state, created_at, delivered_at)
disputes(id, order_id, complainant_id, reason, status, owner_admin_id,
         resolution_ref, created_at)
audit_logs(id, actor_user_id, action, object_type, object_id,
           previous_hash, new_hash, reason, created_at)
ratings(id, order_id, rater_id, target_type, target_id, score,
        comment, moderation_state)
feature_flags(key, campus_id_nullable, enabled, config_json, changed_by)
```

### 15.9 Minimum integrity invariants

1. Order `grand_total_minor` is consistent with immutable accepted line totals and approved fees.
2. No `PAID_CONFIRMED` status without verified provider evidence or explicitly recorded authorized offline reconciliation procedure.
3. Only the vendor/authorized staff can confirm vendor inventory and quotes.
4. Exactly zero or one active winning runner per delivery job; reassignment must invalidate old active custody/assignment state appropriately.
5. A runner cannot complete a job before required pickup state (except explicitly supported no-pickup service types).
6. A paid order cannot quietly change price without buyer consent, supplementary payment/refund and audit trail.
7. Runner earnings and tip are never counted as seller product revenue.
8. Every monetary external callback/reference is uniquely processed.
9. Completion PIN is never stored in readable plain text or exposed to unrelated participants.
10. No precise buyer drop-off location to unmatched runner offers.

---

## 16. Illustrative API and event contracts

Routes below are examples, not settled public API definitions. Auth, versioning, validation, authorization, rate limiting, tracing and error schemas apply to every route.

### 16.1 Authentication, role and profile

```http
POST   /v1/auth/google
POST   /v1/auth/email/start
POST   /v1/auth/email/verify
GET    /v1/me
PATCH  /v1/me
GET    /v1/me/roles
POST   /v1/me/runner-application
POST   /v1/me/active-role
GET    /v1/me/addresses
POST   /v1/me/addresses
PATCH  /v1/me/addresses/:id
DELETE /v1/me/addresses/:id
```

### 16.2 Discovery, catalog and chat

```http
GET    /v1/services?campus_id=...
GET    /v1/stores?campus_id=...&service=food&open=true
GET    /v1/stores/:id
GET    /v1/stores/:id/products
GET    /v1/products/:id
POST   /v1/conversations
GET    /v1/conversations/:id/messages
POST   /v1/conversations/:id/messages
POST   /v1/vendor/quotes
POST   /v1/quotes/:id/add-to-cart
```

### 16.3 Checkout and orders

```http
GET    /v1/cart
POST   /v1/cart/lines
PATCH  /v1/cart/lines/:id
DELETE /v1/cart/lines/:id
POST   /v1/checkout/estimate
POST   /v1/order-requests                     // creates vendor-confirmation request
GET    /v1/orders/:id
POST   /v1/orders/:id/approve-revision
POST   /v1/orders/:id/select-fulfillment
POST   /v1/orders/:id/payment-intents
POST   /v1/orders/:id/cancel
GET    /v1/me/orders
POST   /v1/orders/:id/tips
POST   /v1/orders/:id/disputes
```

### 16.4 Service requests, vendor decisions and dispatch

```http
POST   /v1/tasks/package
POST   /v1/tasks/custom
POST   /v1/laundry/bookings
POST   /v1/gas/quotes                       // enabled only for authorized specialty partners
POST   /v1/vendor/orders/:id/accept
POST   /v1/vendor/orders/:id/propose-change
POST   /v1/vendor/orders/:id/reject
POST   /v1/vendor/orders/:id/ready
GET    /v1/runners/nearby                   // sanitized view only
POST   /v1/delivery-jobs/:id/runner-choice
POST   /v1/runner/presence
GET    /v1/runner/offers
POST   /v1/runner/offers/:id/accept
POST   /v1/runner/offers/:id/decline
POST   /v1/delivery-jobs/:id/verify-pickup
POST   /v1/delivery-jobs/:id/verify-delivery
```

### 16.5 Webhooks, back office and finance

```http
POST   /v1/webhooks/payments/:provider     // signature verified, idempotent
GET    /v1/admin/dispatch
GET    /v1/admin/finance/reconciliation
POST   /v1/admin/orders/:id/reassign
POST   /v1/admin/orders/:id/refund
PATCH  /v1/admin/pricing-policies/:id
PATCH  /v1/admin/configuration/vendor-timeout
POST   /v1/admin/vendor-approvals/:id/decision
POST   /v1/admin/runner-approvals/:id/decision
```

### 16.6 Illustrative order request payload

```json
{
  "cart_id": "cart_123",
  "campus_id": "abu_samaru",
  "fulfillment": "DELIVERY",
  "timing": {
    "mode": "SCHEDULED",
    "window_start": "2026-10-23T14:00:00+01:00",
    "window_end": "2026-10-23T14:30:00+01:00"
  },
  "delivery_address_id": "addr_456",
  "runner_preference": {
    "mode": "PREFERRED_RUNNER",
    "runner_id": "runner_789",
    "fallback": "ASK_BUYER"
  },
  "expected_quote_version": 4,
  "idempotency_key": "opaque-client-generated-id"
}
```

**Do not trust client-submitted fee totals or vendor prices.** The server calculates from validated cart, accepted quotes, policy version and route.

### 16.7 Domain event examples

`VendorOrderRequested`, `VendorOrderAccepted`, `VendorOrderRevisionProposed`, `VendorOrderTimedOut`, `FeeQuoteIssued`, `RunnerOfferCreated`, `RunnerOfferAccepted`, `RunnerAssignmentConfirmed`, `PaymentVerified`, `OrderPreparationStarted`, `OrderReadyForPickup`, `PickupVerified`, `DeliveryVerified`, `TipReceived`, `RefundRequested`, `RefundSettled`, `RunnerPayoutProcessed`.

All events should carry stable ID, entity ID, event timestamp, correlation/request ID and schema version. Consumers should tolerate redelivery and out-of-order arrival.

---

## 17. Security, trust, safety and compliance

### 17.1 Identity and authentication

- Use secure authentication flows, short-lived access tokens/session controls, refresh-token rotation as appropriate and device/session revocation.
- Role-based plus **resource-based** authorization: being a vendor is not permission to access another vendor's orders.
- Encrypt sensitive data in transit and at rest; protect secrets with managed secret storage.
- Runner and specialist-provider onboarding needs identity verification and appropriate review, not just a profile photo.
- Admin accounts use stronger authentication and least-privilege permissions.

### 17.2 Payments and anti-fraud

- Implement provider server-to-server transaction verification and webhook authentication.
- Strong idempotency on creation/processing of orders, tips, refunds and payouts.
- Never store raw card details unless covered by a compliant certified arrangement; use hosted checkout or provider tokenization.
- Track suspicious cancellations, self-delivery, collusion, repeated tip/refund abuse, fake vendors and account farming.
- Manually review suspicious transactions while minimizing false positives and providing a dispute route.

### 17.3 Safety and prohibited actions

- Restrict unsafe goods, unauthorized medication fulfillment, risky transfers and illegal activities through platform policy and operational controls.
- Cooking gas **only** through appropriate qualified and authorized suppliers, handlers and transport arrangements; verify current local requirements and insurance before launch.
- Runner service areas and modes must comply with university/security and local transport rules.
- Implement emergency incident escalation, support contacts and policies for customer harassment, runner misconduct, damaged goods and failed handovers.
- Buyers and runners must receive clear item/route eligibility instructions before accepting.

### 17.4 Data protection and privacy

- Assess applicable Nigerian privacy/data protection obligations with qualified advice before go-live, particularly identity verification and precise location processing.
- Collect only necessary data, disclose purposes, limit access, define retention/deletion schedules and support valid user-data requests.
- Pre-assignment jobs show approximate areas; exact buyer phone/address only after appropriate assignment and only to participants who need it.
- Avoid recording calls without proper grounds/notice; moderate messages/attachments and provide report/block tools.
- Store proofs/attachments privately with scoped signed URLs, malware/format checks and expiry.

### 17.5 Campus launch permissions

Before relying on campus pickups or student-runner access, confirm institutional business activity permission, vendor participation rules, rider entry/access arrangements, available delivery hours, and any restrictions on bikes or motorized transportation. Document responsible contacts and escalation channels.

### 17.6 Contracts and consumer terms

Prepare buyer terms, vendor terms, runner agreements, privacy notice, cancellation/refund policy, prohibited-items policy, tip policy, payment/settlement terms, dispute process and customer support contacts. This blueprint is **not legal, regulatory, tax or insurance approval**.

---

## 18. Admin dashboard and operations

### 18.1 Daily operations views

| Dashboard | Core controls/measurements |
|---|---|
| Live orders | New, vendor pending, payment pending, preparing, pickup pending, in transit, exceptions |
| Dispatch board | Online eligible runners, unassigned jobs, expiring offers, reassignment alerts |
| Vendor control | Approvals, Open/Busy/Paused, late acceptance, repeated cancellations |
| Runner control | Verification, active jobs, rating, incident flags and earnings |
| Support | Failed delivery, payment dispute, cancellation, loss/damage cases |
| Finance | Payments, failed/refunded charges, settlement allocations, payout batches, reconciliation |
| Configuration | Service-area polygons, fee policies, minimum payouts, timeouts, enabled service cards |
| Analytics | Funnel, average dispatch time, fulfillment and on-time rates, repeat orders |

### 18.2 Administrative guardrails

- Distinguish configuration from actual price quotes; changes apply by **effective policy version** and do not rewrite accepted orders.
- Limit sensitive actions, enforce reason codes and consider two-person approval for high-value refunds/payout edits.
- Record every manual delivery completion/cancellation override with explanation and evidence.
- A support agent should not gain access to full vendor bank data or unrelated precise location history.
- Build an incident playbook for PSP outage, SMS/push outage, location outage, vendor mass closure and serious runner safety incidents.

### 18.3 Customer support playbooks

- “Vendor not accepting” → verify timeout, notify, cancel/retry/alternate store.
- “Runner no show” → verify assignment/ETA, rematch, contact buyer, optional cancellation/refund.
- “Wrong item” → compare order snapshot and handover proof; vendor support/dispute.
- “Paid but app says pending” → gateway reference lookup; never ask buyer to pay twice by default.
- “Laundry missing item” → inspect collection/return records, provider acceptance and claim timeline.
- “Gas-cylinder concern” → specialist stop-work escalation; do not instruct unqualified runners to handle equipment.

---

## 19. Quality assurance and acceptance criteria

### 19.1 Core buyer acceptance criteria

**Given** a student is in a supported service zone, **when** they tap Food & Drinks, **then** they see only eligible/visible vendors with correct operating state and meaningful filters.

**Given** a restaurant meal has mandatory portion choice and optional add-ons, **when** the buyer taps Add, **then** the customization sheet enforces constraints and updates total before committing to cart.

**Given** a quoted unlisted product has expired, **when** the buyer attempts checkout, **then** checkout rejects stale price and offers renewed vendor confirmation.

**Given** Delivery has no eligible runner capacity, **when** a buyer reaches fulfillment, **then** Delivery cannot be purchased and Pickup is offered only if permitted by that service/vendor.

**Given** a preferred runner declines a provisional offer, **when** the response arrives, **then** the buyer sees fallback options; the app does not silently assign a different runner against an explicit no-fallback choice.

**Given** a buyer enters a scheduled time, **when** the service/zone/vendor doesn't support that window, **then** the app suggests valid slots instead of accepting an impossible commitment.

**Given** a buyer adds a checkout tip, **when** order is completed, **then** the tip is attributed in full to the correct runner; an additional after-delivery tip is separate and explicitly labeled.

### 19.2 Vendor acceptance criteria

- Open/Closed follows per-day hours, holidays and manual pause precedence.
- Busy Mode changes displayed prep estimate/capacity without falsely closing fulfilled orders.
- Store receives order request with accurate item/modifier/quantity snapshots.
- Vendor changes to order price require a revised quote and buyer approval.
- Vendor sees **Paid** only following authoritative gateway confirmation.
- Two authorized staff racing to accept/change the same request produce one valid state transition.

### 19.3 Runner acceptance criteria

- Unverified/offline runners cannot accept jobs.
- A runner can see job payout before accepting and is not shown unnecessary precise buyer data.
- Two runners racing to accept an open request cannot both own the job.
- No runner is dispatched toward a vendor merely because a buyer selected their profile.
- Pickup and delivery proof are validated server-side and tied to the correct job.
- Runner payout cannot occur twice if webhook/job retry occurs.

### 19.4 Payment test cases

1. Normal successful payment and merchant allocation.
2. Redirect success but delayed webhook.
3. Webhook delivered twice/out of order.
4. Buyer refreshes or retries Pay rapidly.
5. Payment confirmed after buyer closes browser.
6. Failed charge, expired request and abandoned checkout.
7. Cancel/refund before vendor preparation.
8. Partial refund of one vendor from a multi-vendor order.
9. Payout settlement failure and retry.
10. Tip paid once, extra tip optionally paid afterward, tip refunded on valid cancellation.
11. Admin manually resolves a PSP mismatch with proper audit trail.
12. Payment provider temporarily unavailable; system blocks unsafe confirmations.

### 19.5 Non-functional targets (initial engineering goals, validate with pilot)

- No duplicate payments or active winning delivery assignments; all financial mismatches surfaced for reconciliation.
- Service operational logs and traces for all order transitions.
- Responsive mobile layouts on low/mid-range Android devices and low-bandwidth networks.
- Secure authorization across every vendor, runner and support resource.
- Accessible forms, keyboard operation, visible validation and readable low-contrast/disabled states.
- Monitor median and p95 API latency, dispatch-offer delivery time, checkout failure and notification delivery rates; set SLOs once real traffic is measured.
- Backups with restoration exercises and a documented incident response plan.

### 19.6 Pilot business thresholds (aspirational, not forecasts)

- At least 90% of accepted pilot orders completed under agreed service policy.
- Zero unreconciled duplicated platform payouts/charges.
- A measurable repeat-buyer rate and positive contribution margin trend.
- Faster vendor-response times and fewer timeout-related failures week over week.
- Incident-free handling for any specialist service permitted into the pilot.

---

## 20. Launch, metrics and commercial validation

### 20.1 Field validation before finalizing pricing or assumptions

Interview a deliberately mixed group of ABU/Samaru stakeholders: student buyers, hostels, food vendors, provision shops, laundry operators, prospective runners and campus authorities. Validate actual service demand, acceptable fees, peak periods, operating restrictions, partner willingness, settlement needs and competitor usage.

### 20.2 Lean pilot

- Start in a small, clearly marked area of Samaru/ABU with pre-agreed access and operating hours.
- Onboard a small number of reliable vendors and verified runners; prioritize quality over listing count.
- Operate several manually supervised test days with real order/settlement reconciliation.
- Launch limited publicly only once store response, dispatch, safety and refunds can be supported.
- Add services after observing real demand, not just because the service can be coded.

### 20.3 North-star and supporting KPIs

**North-star metric:** successfully completed, paid and verified campus service orders that meet the promised service window, tracked alongside contribution margin and repeat behavior.

Supporting metrics:

| Funnel/quality area | Metric |
|---|---|
| Discovery | Home→service selection, search success, store view→cart |
| Conversion | Cart→request, vendor-confirmation rate, request→paid |
| Vendor | Median accept time, rejection/timeout rate, out-of-stock rate |
| Dispatch | Eligible runner supply per zone/hour, offer accept rate, time to assign, cancellation rate |
| Delivery | Pickup punctuality, on-time completion, failed delivery rate |
| Financial | Gross merchandise value, platform revenue, contribution margin/order, refund cost |
| Repeat | Buyers with second order within 30 days, orders per retained buyer |
| Trust | Complaints per 100 orders, severe incidents, dispute resolution time |
| Runner health | Earnings/active hour, task acceptance, reassignments, churn |
| Specialist | Laundry item-accuracy/return compliance; gas partner compliance if launched |

Separate **GMV** (customer spend on products/services) from **QuickErrand revenue**; don't mistake the former for income.

### 20.4 Revenue hypothesis

Test a transparent service fee and/or delivery margin initially; test vendor commissions carefully once merchants have evidence of incremental demand. Avoid unrealistic economics that depend on runners accepting below-cost jobs or vendors giving up unsustainable margins.

### 20.5 Budget categories to estimate locally

Business/contract/compliance work; campus access; runner onboarding and verification; vendor onboarding; hosting/maps/messaging; payment and refunds; customer support; emergency incident and lost-item reserves; growth experiments. **Do not interpret any previous illustrative budget as a price quote.**

---

## 21. Build roadmap and milestones

This is a **dependency-based order**, not a promise that the entire platform can safely launch in a fixed number of weeks. Adjust to solo-founder development capacity and partner readiness.

### Phase 0 — Discovery and operational feasibility

**Deliverables:** verified user journeys, narrowed pilot service zone, vendor/runner interviews, campus access plan, payment provider due diligence, approved prohibited-items policy, fee experiment plan and final design backlog.

**Exit gate:** at least a small set of launch-ready vendors and runners, validated dispatch constraints, route coverage and payment/settlement approach.

### Phase 1 — Foundations

Build: authentication, roles, location/address book, service taxonomy, vendor onboarding and approval, store details, opening hours, pause/busy status, products/variants/add-ons, image/media management, admin essentials.

**Exit gate:** a test buyer can browse verified stores and construct a correct cart with variants and saved delivery locations.

### Phase 2 — Commerce transaction

Build: vendor request acceptance/suggest-change/reject, cart quote versioning, Checkout UI, payment intents/webhooks, ledger foundation, Pickup orders, order events/notifications, vendor order inbox, refund handling.

**Exit gate:** a paid Pickup order completes end to end, with sound accounting and retry/failure tests.

### Phase 3 — Runner delivery

Build: runner onboarding/verification, presence, location permissions, zone filtering, standard fee engine, automatic/selected/open dispatch, provisional offers, assignment concurrency, pickup/delivery PINs, earnings/tips, reassignment/support board.

**Exit gate:** real controlled deliveries with reliable confirmations, accurate payouts and a clearly documented no-runner path.

### Phase 4 — Flexible orders and communications

Build: Ask Store/chat, attachments, vendor-generated custom quotes, Send Package, limited Custom Errand, ASAP/scheduling, confirmation/reconfirmation jobs, runner selection UX and robust cancellation/refund states.

**Exit gate:** task and vendor quotes cannot lead to unapproved changes; expired/stale scheduled requests recover correctly.

### Phase 5 — Controlled expansion

Pilot: laundry two-leg workflow, up-to-two-vendor cart, runner-assisted verification when needed; evaluate customer support load and timing economics.

**Exit gate:** separately measured successful repeat operations and no hidden runner/provider costs.

### Phase 6 — Specialist and advanced capability

Only after independent readiness: authorized gas refill partnerships, voice calls, sophisticated route batching, optional loyalty/reorder improvements, more campuses, and any additional gated regulated services.

### Suggested delivery artifacts by phase

- User story backlog with priority, dependencies and acceptance criteria.
- Figma design system and responsive screen designs.
- State-transition tables and sequence diagrams.
- ERD, API OpenAPI schemas and database migration plan.
- Payment integration test plan and ledger reconciliation specification.
- QA matrix, release checklists, monitoring dashboards and operations manuals.
- Vendor onboarding kit, runner handbook and customer help center.

---

## 22. Risks, dependencies and open decisions

### 22.1 Major risks

| Risk | Potential impact | Mitigation |
|---|---|---|
| Too few active runners at peak time | Buyers cannot complete delivery | Density-based pilot, truthful delivery availability, shift coverage |
| Busy/unresponsive vendors | Delays and abandoned carts | Busy/pause mode, staff accounts, timers, custom quotes, vendor response training |
| Underpriced deliveries | Runner churn, negative unit economics | Field-tested fee rules, minimum earnings, route constraints |
| Runner reserved too early | Wasted time/cancellations | Provisional offers and dispatch near readiness |
| Settlement and refund complexity | Disputes, loss and blocked funds | Approved PSP flow, subledger, reconciliation and support playbooks |
| Multi-vendor orchestration | Inconsistent food readiness/partial cancellations | Two-store limit, explicit approvals, staged rollout |
| Unlisted product confusion | Wrong prices/items | Structured vendor quotes, price versioning, buyer approval |
| Missed scheduled commitments | Loss of trust | Reconfirmation, booking cutoffs, disclosed windows and fallback |
| Precise-location misuse | Privacy/safety harm | Access limitation, purpose limitation, retention and incident response |
| Gas/service compliance | Safety and legal exposure | Gated specialist partnerships only |
| Weak campus permissions or logistics | Runner blocked at gates, delays | Institutional discussions and permitted transport planning |
| Scope creep | Slow/no launch | Phase gates, metrics-led activation, clear non-goals |

### 22.2 Decisions fixed by the product vision

- Service-led homepage; vendor listings **inside vendor-backed services**.
- Home also has universal search and a small nearby-stores section.
- Registered sellers set item prices and prepare/fulfill product orders.
- Buyer can choose a runner, auto-match, or post to eligible runners.
- **No buyer proposed runner fees**; all normal fees are system-calculated.
- ASAP and Scheduled supported where the relevant service can fulfill them.
- Runner tips are optional and tracked separately; policy intends full amount for runner.
- Food uses normal menus, variants and add-on modal/bottom sheet.
- Unlisted products can be requested by chat and added from vendor-issued quote.
- Cooking gas has its own quantity/cylinder/partner booking UI and qualified delivery rules.
- Students can switch buyer/runner modes after runner approval.
- Pickup always means **buyer personally collects from the store**, without a runner.
- Vendor response timeout is configured by Super Admin; no-runner availability does not imply a phantom delivery.

### 22.3 Important decisions still requiring validation

1. **Brand:** QuickErrand vs QuickErrands, trademark/domain and company name.
2. **Exact coverage:** ABU buildings, Samaru off-campus shops, gated areas, transport access and time restrictions.
3. **Actual tariffs:** base fee/distance bands, runner minimums, vendor commissions, fee collection and taxes.
4. **PSP contract:** marketplace splits, vendor onboarding, settlement timing, refunds, reversals and runner payout rails.
5. **Payment timing:** authorization versus prepaid refundable charge for unassigned custom tasks and scheduled bookings.
6. **Scheduling policy:** permitted booking horizon, cutoff, precise service-window promises and rider advance reservations.
7. **Provider eligibility:** laundry operations, gas partner verification and specialist insurance.
8. **Cancellation and failed-delivery compensation:** fair buyer, vendor and runner obligations by stage.
9. **Transport modes:** walking, cycling and other legally and campus-permitted delivery methods.
10. **Runner acceptance rules:** eligibility, active task count, trust tiers, support-led handoff for incidents.
11. **MVP cutline:** whether two-store checkout and laundry pilot should go live on day one or after core delivery reliability is demonstrated.
12. **Voice calls and safety:** call availability, abuse controls, costs and permitted recording rules.

These are not reasons to delay all development: model the decisions as configurable policies where appropriate, but **do not hardcode unvalidated financial or compliance assumptions**.

---

## 23. Final reference journeys

### 23.1 Food order with customization and chosen runner

**Scenario:** student wants MamaT Kitchen Jollof Rice with Chicken; student prefers Runner R.

1. Home → Food & Drinks → MamaT Kitchen.
2. Tap Jollof Rice → bottom sheet opens → choose portion and Chicken add-on → quantity 1 → Add to Cart.
3. Open Cart → select Delivery to saved hostel location → ASAP.
4. Show calculated fee and optional tip (default none); buyer selects **Choose My Runner** → Runner R.
5. Vendor receives exact request and accepts, gives expected prep time.
6. Runner R accepts provisional delivery; if unavailable, buyer is asked to allow automatic reassignment.
7. Buyer sees final payment total and pays; gateway confirms server-side.
8. Vendor prepares; runner receives timed confirmed pickup assignment.
9. Runner verifies collection; buyer tracks delivery; buyer enters completion PIN.
10. Runner base earning and any tip become payable; buyer can rate and optionally tip after delivery.

### 23.2 Provision store item not in catalog

1. Home → Groceries & Shops → Store A.
2. Buyer cannot find a certain 400g product; taps **Ask Store** and describes it.
3. Store staff confirms stock, creates product quote with final price and 15-minute example expiry.
4. Buyer adds quoted item to cart; checkout validates current quote and availability.
5. Buyer chooses Pickup or Delivery, schedule/runner options as eligible, confirms, pays and receives item.

### 23.3 Scheduled parcel delivery broadcast to runners

1. Home → Send Package → enter origin, destination, recipient, package band and notes.
2. Choose **Schedule for Later** and an eligible pickup window.
3. Choose **Post to Available Runners**. QuickErrand quotes its standard calculated fee, not a buyer offer.
4. Buyer confirms and uses the disclosed payment/booking method.
5. Platform creates future dispatch reservation/reconfirmation; nearby eligible runners are offered the task at the appropriate time.
6. One runner atomically accepts, performs pickup, delivers, receives PIN confirmation and earns the standard payout.

### 23.4 Laundry collection and return

1. Home → Laundry → select provider → Wash & Fold and item quantities.
2. Choose pickup/return windows and review provider quote and **two** delivery charges.
3. Provider confirms; buyer pays according to approved provider and logistics rules.
4. Collection runner picks up sealed, tagged items; provider acknowledges receipt.
5. Provider marks clean items ready; a return runner delivers them and captures proof.
6. Buyer verifies received items; any missing/damaged garment follows the service dispute policy.

### 23.5 Gas refill through approved specialist partner

1. Home → Gas Refill (only when enabled) → select an approved station/provider.
2. Enter requested kg **per cylinder**, number of cylinders, capacity/type and collection details.
3. Review calculated total kilograms and provider-proposed pricing breakdown.
4. Provider approves cylinder/service safety and final quotation; buyer approves/pays.
5. Authorized specialist fulfills collection/refill/return or approved cylinder exchange.
6. Buyer confirms receipt and receives itemized receipt. Student runners do not handle LPG cylinders under the ordinary courier program.

### 23.6 Completion flow shared across services

**Order or task finished → proof verified → buyer receives receipt/status → can rate → can optionally tip eligible runner → support and order history remain accessible.**

---

## Final build directive

Build QuickErrand as **one modular, service-first campus application** with three major experiences:

- **Shop from a Vendor:** a real storefront, product/variant/add-on customization, chat-based custom quotes, vendor confirmation and buyer payment with supported merchant settlement.
- **Send or Request an Errand:** a task-specific form with ASAP/scheduled timing and standard calculated runner fee; buyer may choose, auto-match or broadcast to eligible runners.
- **Book a Specialist Service:** provider-specific forms (laundry, eventually gas) with tailored verification, fulfillment legs and safety constraints.

Every experience uses consistent identity, service zones, addresses, order history, scheduling, payments, dispatch eligibility, notifications, dispute handling and optional tips. **Keep normal runners focused on fulfillment, not vendor price-setting or self-funded product purchases.**

> **The non-negotiable foundation:** vendors sell; qualified partners provide specialist services; runners accept eligible transport/tasks; buyers approve clear terms; QuickErrand safely coordinates the complete workflow.

---

**Document maintenance:** On every major feature decision, update the scope table, state models, pricing/settlement rules, UX inventory, data model, API contracts and acceptance tests in the same change. Treat this as a living implementation specification—not a substitute for signed payment-provider agreements, operational trials, campus approvals or legal/safety review.
