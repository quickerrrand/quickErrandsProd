# Frontend Delivery Progress

**Status:** historical phase log (last phase entry 25 October 2026). For what is live
today see [STATUS.md](../STATUS.md). Some screens now call the API; others still use
demo data, and admin modules that are not built are disabled.

## Phase 1 — foundation and buyer entry

Completed:

- Next.js App Router, strict TypeScript, Tailwind semantic tokens and supplied
  QuickErrand assets.
- Shared accessible Buyer shell, desktop header, mobile bottom navigation,
  reusable inputs, buttons, notices, pills, and tabs.
- Approved solid-color Welcome and Buyer Home experiences.
- Responsive layouts and no-gradient design rule.

## Phase 2 — Buyer frontend

Completed:

- Simulated account entry, Food and Grocery discovery, vendor storefronts,
  configurable catalog items, one-vendor cart and demo checkout.
- Send Package and safe Custom Errand request forms with ASAP/scheduled windows,
  matching preferences, safety acknowledgement and fee previews.
- Compliance-gated Gas and later-phase Laundry states.
- Orders, service timelines, cancellation/refund display, Buyer Wallet,
  conversations/structured quotes, saved places and profile preferences.
- Cross-feature mock state with immutable-looking order, payment and refund
  records. Buyer credits, real payments, and money movement remain unavailable.

## Phase 3 — Runner frontend

Completed:

- Dashboard, explicit availability toggle, offer list, provisional acceptance
  messaging, jobs, runner earnings/payout presentation, messages and profile.
- Runner wallet is distinct from Buyer Wallet.
- Gas eligibility remains explicitly separate from ordinary runner availability.

## Phase 4 — Vendor frontend

Completed:

- Overview, order response/preparation flow, compact catalog management,
  simulated structured inquiries/quotes, earnings and Business Settings.
- Availability includes an editable weekly-hours editor and Open/Busy/Paused
  status controls.
- Verification, bank settlement and specialist permissions are clearly shown as
  admin-controlled rather than vendor self-approval.

## Phase 5 — Operations/Admin frontend

Completed:

- Operations overview, guarded manual reassignment, people/provider review,
  service-zone and Gas safety gate, future pricing policy, finance,
  support/disputes and audit views.
- Sensitive operations are labelled simulated and preserve distinctions between
  authorization, capture, refund, payout, custody, qualifications and release
  gates.

## Phase 6 — integration readiness

Completed:

- Feature-based routes, typed route constants, shared presentation components
  and typed mock state/reducers keep UI code ready for HTTP adapters.
- UI does not implement NestJS, a database, real authentication, payments,
  payouts, maps, live location, or notifications.
- Mockup assets are copied into `apps/web/public` when needed; `mockup/` is not
  imported at runtime.

## Verification evidence

Only CI runs count as evidence of passing checks; see [STATUS.md](../STATUS.md).

## Backend handoff boundary

Before connecting these screens to NestJS, replace the demo providers/reducers
with authenticated, role- and resource-scoped API adapters. Keep authoritative
pricing, payment, refund, dispatch, provider eligibility, audit and settlement
rules on the server. Do not use the frontend mock state as a business-rules
implementation.
