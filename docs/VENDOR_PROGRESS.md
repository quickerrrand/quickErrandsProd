# Vendor Dashboard Progress

Overall status: see [STATUS.md](STATUS.md). This file records vendor-portal design notes.

## Scope

The Vendor Portal is a unified workspace for approved Food & Drinks and Grocery vendors, with Cooking Gas Refill (gated) and future Laundry providers. Pharmacy is out of scope pending PCN/NAFDAC counsel review. Send Package and Custom Errand are runner/dispatch services and are intentionally not vendor-store workspaces.

## Audit baseline

The existing frontend preview routes already used one shared workspace and seven routes: Overview, Orders, Catalog, Inquiries, Availability, Earnings and Settings. The prior implementation had active-business-scoped catalog, order, quote, hours, settings, staff and settlement mock state, but lacked a documented capability model, scoped notification state, consistent order detail lifecycle coverage and a fuller inbox/financial operations surface.

The approved `mockup/` source was inspected as a visual and interaction reference. It is not modified by this work.

## Shared foundation completed

- Typed vendor business capabilities and service workflows are centralized in `vendor-types.ts` and `vendor-state.ts`.
- Active business data remains isolated for orders, products, inquiries, settlements and notifications.
- Food, grocery, gas and laundry fixtures are represented through the same portal contract.
- Gas ordinary-runner delivery remains disabled until an operations-controlled specialist arrangement exists.
- Vendor roles expose presentation permissions for Owner, Manager, Order Staff, Catalog Staff and Finance Staff. Backend enforcement remains required.
- Vendor document submissions remain pending review; frontend state never grants self-approval.

## Completed frontend workspace

- Overview now derives operational metrics, decision queues, catalog alerts, inquiries, availability and settlement indicators from active-business state.
- Orders support search, status filtering, detail views, activity timelines and service-safe vendor transitions. Delivery completion remains outside vendor control; vendors cannot assign runners.
- Catalog supports food variants/add-ons, grocery stock indicators, plus gas refill pricing/cylinder fields.
- Inquiries provide a responsive conversation workspace, unread state, replies, structured quotes and escalation feedback.
- Availability supports status, hours, pauses and scheduling preferences, while permission and compliance guards protect mutation paths.
- Earnings provides overview, transactions, settlements, refund/adjustment and report states without claiming a bank transfer or allowing a vendor to fabricate a refund.
- Settings covers business profile, verification evidence, settlement requests, staff roles, notification preferences, service safeguards and security preferences.
- The shared portal includes an active-business switcher, role-aware navigation, notification centre and active-business data isolation.

## Frontend limitations and backend integration points

- Screens not yet wired to the API use simulated client-side data; payment, settlement, approval, timeout, dispatch and permissions require server-side authorization and durable event processing.
- Vendor availability needs server-calculated timezone, capacity and exception enforcement before it drives buyer availability.
- Product/stock, gas provider compliance, audit records and staff permissions require backend validation.
- End-to-end visual checks still need completion at 320 px, 375 px, 430 px, tablet and desktop widths. A browser verification attempt was deliberately stopped by the user before interaction automation continued.

## Verification

Passing checks are evidenced only by CI runs ([quality.yml](../.github/workflows/quality.yml)); earlier local test counts are not maintained here. Server-side rule now enforced: vendor staff cannot complete QuickErrand deliveries or assign runners.
