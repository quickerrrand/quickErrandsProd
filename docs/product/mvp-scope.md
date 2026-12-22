# QuickErrand Product Scope

**Status:** Current planning baseline derived from the latest product decisions. Build status: [STATUS.md](../STATUS.md). This is not launch authorization. Commercial, campus-access, safety, payment-provider, privacy, and legal gates remain open. The latest decisions in this file supersede conflicting release statements in the original master blueprint; see its precedence note.

## Product definition and participants

QuickErrand connects buyers (students and other eligible campus users), approved vendors/specialist providers, verified runners, and operations staff. A user may be both buyer and runner on one identity; runner mode and service eligibility are granted separately after approval. QuickErrand coordinates commerce and task fulfillment; vendors set product prices, while the platform calculates normal delivery/errand fees.

## Customer-facing services

| Service | Model | Release | Activation conditions |
|---|---|---|---|
| Food & Drinks | Vendor-backed | Intended MVP | Approved vendor, catalog, service zone, operating and payment readiness |
| Groceries & Shops | Vendor-backed | Intended MVP | Approved shop, product/quote and stock rules, service-zone readiness |
| Send Package | Task-based | Intended MVP | Route/package policy, eligible runner and proof/recovery path |
| Custom Errand | Task-based | Intended MVP | Defined safe taxonomy, review policy, standard quote, no runner-funded purchases |
| Cooking Gas Refill | Specialist-provider-backed | Intended MVP, compliance-gated | Verified provider and station, permitted fulfillment/transport model, documented safety/insurance/campus/regulatory approvals, trained/approved personnel, operations readiness |
| Laundry & Dry Cleaning | Specialist-provider-backed | Later release | Separate approval and validated collection/processing/return workflow |

“Five intended MVP services” does **not** mean all five will necessarily be orderable on day one. If Gas Refill has not passed its explicit activation gate, it remains unavailable/Coming Soon and the launch has four enabled services. No UI state or admin toggle substitutes for approval evidence.

## MVP capabilities

- Service-led buyer home, universal discovery, supported-zone locations and saved places.
- Food and grocery storefronts with service-specific catalogs; food variants/add-ons; structured Ask Store inquiries and expiring vendor-issued quotes for grocery/unlisted products.
- Single-vendor cart and pickup/delivery where the provider allows it. Vendor confirms stock, price, and readiness before final payment. Any revision needs buyer approval.
- Send Package with route, recipient, package constraints, eligibility checks, proof of pickup, and recipient completion verification.
- Custom Errand with defined categories, task review, standard system-calculated fee, ASAP/scheduled windows, and no personal runner financing.
- Automatic, preferred-runner, and open-request dispatch where each service/mode is eligible. One active winner per job; no buyer bids or runner counteroffers.
- ASAP and scheduled service windows where capacity and provider policies support them; scheduled work is not an exact-minute promise or indefinite runner reservation.
- Buyer navigation: **Home | Orders | Wallet | Messages | Profile**. Runner navigation: **Dashboard | Jobs | Wallet | Messages | Profile**.
- Buyer Wallet initially presents refund history/status and, only when separately approved, eligible QuickErrand credits. Refunds are not forced into credits. No unrestricted top-ups, transfers, or withdrawals.
- Runner Wallet presents pending/available earnings, tips, payout history/status, and supported payout actions. It is an earnings/payout view, not a commingled buyer balance or assertion of funds held in a QuickErrand bank wallet.
- Optional tips with zero default; the intended policy is 100% of designated tip value for the assigned runner, with payment costs accounted for by QuickErrand unless an explicitly approved policy says otherwise.
- Payment verification, vendor allocation/settlement records, runner earnings/payout records, refunds, support, dispute handling, operational overrides, audit, and reconciliation.
- Gas Refill workflow and surfaces may be designed in the MVP, but public ordering remains disabled until its activation gate is complete. Ordinary runner approval does not grant gas eligibility.

## Technical pilot

Private, supervised, one-zone validation of a vertical slice: a single-vendor order and one safe custom errand, initially ASAP, automatic matching, and controlled operations fallback. Use provider sandboxes/test doubles before real financial activity. The pilot may stage user interfaces and defer less foundational options, but it must validate payment/dispatch failure recovery, assignment races, handovers, refunds, and reconciliation. It does not claim that all MVP services are implemented.

## Later scope and non-goals

Laundry is later. **Pharmacy (including OTC) is out of scope** pending PCN/NAFDAC counsel review. Only ABU Samaru is in pilot scope; ABU Kongo is roadmap only. Multi-vendor checkout, route batching, top-ups, transfers, unrestricted cash handling, unreviewed tasks, voice calls, regulated errands, and general financial wallet features are not MVP commitments. Multi-vendor cart is excluded from the initial public MVP unless separately approved after core single-vendor reliability is demonstrated.

## Scope precedence and terminology

The newest approved product decision is the five-service intended MVP with Gas Refill compliance-gated and Laundry later. The master blueprint’s earlier release tables that classify Gas as later are superseded for planning. “Runner available for gas” at signup means **interest/application only**; gas work requires separately approved service-specific eligibility. See [user flows](user-flows.md), [workflow architecture](../architecture/order-workflows.md), [decisions](../DECISIONS.md), and [roadmap](../operations/roadmap.md).
