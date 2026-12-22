# QuickErrand — Current Status

**This is the single status page.** Other documents link here instead of repeating status claims. Updated: 22 December 2026 (fix pass).

## Summary

| Area | Status |
|---|---|
| Product | Pre-launch. No public users, no real money. Not production-ready. See [launch gates](operations/launch-gates.md). |
| Web (`apps/web`) | Buyer, vendor, runner and admin screens exist. Screens call the API; fixture data appears only when `NEXT_PUBLIC_DEMO_MODE=true` (bannered). Admin modules marked "Not built" below are disabled in the UI. |
| API (`apps/api`) | Partially implemented NestJS modular monolith: auth, campus, catalog, vendors, runners, orders, pricing, dispatch, payments, ledger, chat, inquiries, notifications, support, admin, workers. |
| Payments | Paystack integration exists (initialize, verify, webhook, refund). **Untested in production; no live keys used.** Payment simulation exists only when `ENABLE_PAYMENT_SIMULATION=true` outside production. See [ADR-0006](adr/ADR-0006-payment-capture-and-refunds.md). |
| Runner/vendor payouts | **Built but switched off** (`ENABLE_PAYOUTS=false`). Earnings are recognised in the ledger at delivery; no money is transferred until the owner approves [ADR-0007](adr/ADR-0007-runner-payouts.md). |
| Buyer wallet credits / top-ups | Not built and not approved (AGENTS.md, ADR-0004). Refunds go to the original payment method. |
| Pricing | Versioned pricing policy stored in the database with **seed values pending owner approval**. See [business model](product/business-model.md). |
| Services | Food & Drinks, Groceries & Shops, Send Package, Custom Errand: built, pre-launch. Cooking Gas: disabled unless `ENABLE_GAS_SERVICE=true` and compliance gates pass. Pharmacy: out of scope. Laundry: later. |
| Campuses | ABU Samaru only. ABU Kongo and other campuses are roadmap only. |
| Tests / CI | Unit and integration tests exist for both apps. CI ([quality.yml](../.github/workflows/quality.yml)) is the only accepted evidence of passing; no test counts are claimed here. |

## Admin modules

| Module | Status |
|---|---|
| Users (list, suspend/reactivate) | Live |
| Vendors (approve / reject / suspend) | Live |
| Runners (status, per-service eligibility incl. gas evidence + expiry) | Live |
| Audit log (read-only list) | Live |
| Orders (list, cancel with refund) | Live |
| Pricing policies (draft, approve by a second admin) | Live |
| Support tickets | Live |
| Overview / KPIs | Live |
| Dispatch centre | Live (retry, reassign) |
| Services & gates | Not built (UI disabled); controlled by server env flags |
| Finance & payouts | Live (reconciliation, disputes, payout batches; transfers off) |
| Wallets | Not built (UI disabled) |
| Campuses & zones | Not built (UI disabled) |
| Promotions | Not built (UI disabled) |
| Analytics & reports | Not built (UI disabled) |
| Notifications / broadcasts | Not built (UI disabled) |
| Admin team & roles | Not built (UI disabled); only `SUPER_ADMIN` exists |
| Settings & security | Not built (UI disabled) |

The audit log is append-only by convention in application code; it is **not** cryptographically immutable and a database superuser can alter it.

## Known gaps (high level)

- Payouts, settlement, reconciliation and disputes are built but untested against real Paystack; transfers are off until ADR-0007 is approved.
- No legal sign-offs (privacy, consumer terms, university permission, gas, VAT) — see [launch gates](operations/launch-gates.md).
- MinIO in `docker-compose.yml` is optional and not wired: the storage code always targets Cloudflare R2 (S3 API) for private files and ImageKit for public images.

## Where to look

- Decisions: [DECISIONS.md](DECISIONS.md) · Security: [SECURITY.md](SECURITY.md) · Tests: [TESTING_STRATEGY.md](TESTING_STRATEGY.md)
- Roadmap: [roadmap](operations/roadmap.md) · Launch gates: [launch-gates](operations/launch-gates.md) · **What's left before go-live: [go-live checklist](operations/go-live-checklist.md)**
