# Go-live checklist: what is still incomplete

Updated 22 December 2026, after the go-live engineering pass. Status page: [STATUS.md](../STATUS.md). Legal, partner and regulatory gates: [launch-gates.md](launch-gates.md) (not repeated here).

Size: **S** ≈ under 2 days, **M** ≈ 1–2 weeks, **L** ≈ 3+ weeks, for one engineer.

**Launch rule:** every row in sections 1–4 is closed, and every gate in launch-gates.md is closed or formally waived by the founder in [DECISIONS.md](../DECISIONS.md).

## Status after the go-live engineering pass (22 December 2026)

"Built" means code and tests exist in this repository and pass locally. It does **not** mean tested against real providers, deployed, or approved. Nothing here closes an owner decision or a legal gate.

| Item | Status | Notes |
|---|---|---|
| D1–D8 | **Open: owner** | Code has switches waiting for them: pricing policy approval (D1), `ENABLE_PAYOUTS` (D3/D4), `REFUND_REVERSES_RUNNER_EARNINGS` (D7) |
| E1 runner payouts | Built, **switched off** | Bank verification, holds, maker-checker batches, transfer webhooks, ledger. Transfers refuse to run unless `ENABLE_PAYOUTS=true`, which needs D3 + ADR-0007 approval |
| E2 vendor settlement | Built, **switched off** | Same pipeline as E1 |
| E3 reconciliation | Built | Daily job against Paystack; admin Finance → Reconciliation |
| E4 refund crash-safety | Built | Adopts an existing Paystack refund before retrying |
| E5 disputes | Built | Evidence upload still happens on the Paystack dashboard |
| E6 retention | Built | Daily job. Schedule: runner last location 30 days after last online; chat and attachments 180 days after the order closes; runner ID/gas documents 30 days after rejection or account deletion; vendor documents 30 days after rejection; unused quotes 7 days after expiry; OTPs by Redis TTL. **Counsel must confirm these periods** (launch-gates #5) |
| E7 runner location | Option (b) built: web-only with screen wake lock, "keep screen open" banner and stale-location warnings | Background tracking still needs a native app (option a) |
| E8 chat socket | Built | |
| E9 phone change | Built | |
| E10 email | Built | Provider Resend (`EMAIL_PROVIDER=resend`); untested with a real key |
| E11 option groups | Built | Ordering and vendor editing |
| E12 vendor staff | Built | |
| E13 runner avatar | Built | |
| E14 in-flight PINs | Built (migration 0014 backfill) | Backfilled PINs show in the app; no SMS is sent |
| E15 admin modules | Overview, Dispatch centre, Finance built | Campuses, promotions, broadcasts, analytics, team roles, settings remain disabled (not launch-critical) |
| E16 second admin | Tool built: `pnpm --filter @quickerrand/api admin:grant <email>` | **Ops:** create at least two SUPER_ADMINs |
| O1 deployment | Built: Dockerfiles, `docker-compose.prod.yml`, `deploy/release.sh` | Images build and boot locally. See [deployment.md](deployment.md) |
| O2 staging | Documented + manual deploy workflow | **Ops:** pick a host, fill placeholders, create the environment ([staging.md](staging.md)) |
| O3 managed DB/Redis | **Open: ops** | |
| O4 error tracking/logs | Built: Sentry (off without DSN), JSON logs with PII redaction, request ids | **Ops:** create Sentry project, set DSNs |
| O5 alerting | Built: `/health/live`, `/health/ready`, `/health/ops`; rules in [monitoring.md](monitoring.md) | **Ops:** configure the uptime/alert tool and on-call |
| O6 backups | Scripts built, local drill passed ([backup-restore.md](backup-restore.md)) | **Ops:** schedule backups and run a production restore drill |
| O7–O11 | Smoke scripts + ordered [runbook](runbook.md) | **Ops:** set secrets, Paystack live keys/webhook, Termii sender ID, VAPID keys, domain/CORS |
| O12 push + CI | **Blocked:** Claude has no GitHub access to the repository | CI and deploy workflows have never run on GitHub |
| Q1 browser e2e | Built: 8 Playwright tests (signup → order → pay → vendor → runner delivers with PIN → admin approve/refund, plus the Paystack-return hard load) pass locally ([apps/web/e2e/README.md](../../apps/web/e2e/README.md)) | Found and fixed: runner offers never shown, vendor could not hand over, admin actions rejected, order page hang after payment, sign-out during navigation. CI job not yet run on GitHub |
| Q2 API lint | Built: 0 errors (54 `no-explicit-any` warnings, allowed by config) | |
| Q3 load test | Local smoke passed for orders, webhook burst and claim race ([load-test/README.md](../../load-test/README.md)) | Found and fixed a dispatch-claim deadlock. **Ops:** re-run on staging at forecast peak |
| Q4 security review | **Open:** needs an external reviewer | |
| Q5 accessibility | Automated axe checks pass on checkout, tracking and runner screens | **Open:** manual screen-reader and colour-contrast pass |
| Q6 pilot | **Open** | |

## 1. Decisions only the owner can make (they block engineering)

| # | Decision | Why it blocks launch | Where |
|---|---|---|---|
| D1 | Approve fee levels: delivery fee, service fee, vendor commission, platform delivery share, VAT base | Live pricing uses seed values nobody approved | [business-model.md](../product/business-model.md), admin → Pricing |
| D2 | Payment sequencing: capture → vendor prepares → dispatch, with refund if no runner | Defines who absorbs "no runner" refunds | [ADR-0006](../adr/ADR-0006-payment-capture-and-refunds.md) |
| D3 | Runner payout model (recommended: scheduled Paystack transfers, no withdrawal fee) | Runners do the work but cannot be paid (see E1) | [ADR-0007](../adr/ADR-0007-runner-payouts.md) |
| D4 | Vendor settlement model (Paystack split/subaccounts or scheduled transfers) | Vendors cannot be paid (see E2) | ADR-0007 |
| D5 | Cancellation and refund policy: who pays when the vendor rejects, no runner is found, or the buyer cancels late | Code refunds the full amount; the policy may differ | DECISIONS.md |
| D6 | Package declared-value cap, prohibited items, custom-errand item-cost cap | Code caps estimates, but the numbers are placeholders | launch-gates #23 |
| D7 | Should a full refund after delivery reverse runner earnings already recognised? | Ledger currently reverses them | `payments.service.ts` refund path |
| D8 | Support hours and staffing (who answers tickets and safety escalations) | Support is live in the app with nobody assigned | DECISIONS.md |

## 2. Engineering: must build before go-live

| # | Item | Why | Size |
|---|---|---|---|
| E1 | **Runner payouts** (after D3): bank-account verification (Paystack resolve), scheduled transfers, payout holds, transfer webhooks, ledger postings, admin view | Earnings sit in Runner Payable with no way out. Forbidden by AGENTS.md until D3 is approved. | L |
| E2 | **Vendor settlement** (after D4): same pipeline for Vendor Payable, using the 48h bank-change hold that already exists | Vendors are never paid | M |
| E3 | **Paystack reconciliation job**: daily compare of Paystack transactions and refunds against `payment_attempts` and `payment_refunds`, plus an alert and admin list for mismatches | Unmatched captures and refund mismatches are only logged today (`payments.service.ts` ~367, ~442) | M |
| E4 | **Refund crash-safety**: idempotency key or "find existing refund" lookup before retrying a Paystack refund | Marked `shortcut:` in `payments.service.ts:338`; a crash mid-refund needs manual ops | S |
| E5 | **Chargebacks/disputes**: handle Paystack dispute webhooks, freeze related payouts, admin resolution flow | No dispute handling exists | M |
| E6 | **Data retention jobs**: scheduled purge or anonymisation of location history, chat, OTPs, identity documents, per the retention schedule (launch-gates #5) | NDPA; nothing is ever deleted except on account deletion | M |
| E7 | **Runner location tracking**: the web runner app only shares location while the tab is open. Decide: (a) Expo app with background location ([DECISIONS.md](../DECISIONS.md) "not final"), or (b) launch web-only with foreground location and say so. | Buyers lose tracking when the runner's screen locks | (a) L / (b) S |
| E8 | **Chat over the socket**: chat polls today (`messages-screen.tsx:43` shortcut); add chat events to the tracking gateway | Battery and data drain; delayed messages | S |
| E9 | **Phone number change** via OTP on the new number | Users can't fix a wrong or lost number without support | S |
| E10 | **Email channel**: receipts, refund notices, password reset fallback when SMS fails (no email provider today) | Receipts are expected for paid orders; single point of failure on SMS | M |
| E11 | **Catalog option groups**: web shows only one required single-choice group (`storefront.api.ts:16` shortcut); vendors can no longer edit variants or add-ons | Menus with "protein + drink + extras" can't be ordered or edited | M |
| E12 | **Vendor staff management**: invite, revoke, change role (API has roles; UI buttons disabled) | Owners must share their login, which defeats audit and roles | S |
| E13 | **Runner avatar**: API `PATCH /auth/me/avatar` exists; the runner "Change photo" button is still disabled | Buyers can't recognise their runner | S |
| E14 | **In-flight job migration**: jobs created before migration 0010 have no PIN nonce, so the buyer can't see the PIN | Only matters if real orders exist before launch; otherwise mark not applicable | S |
| E15 | **Admin modules still disabled** (see STATUS.md table). Minimum for launch: Overview KPIs, Dispatch centre (reassign, retry matching), Finance (payouts/refunds/reconciliation views, after E1–E3). Can wait: campuses UI, promotions, broadcasts, analytics export, granular admin roles. | Ops can't run a live day without seeing stuck orders and money | L |
| E16 | **Second admin account process**: pricing approval needs two different SUPER_ADMINs | Pricing changes are impossible with one admin | S (ops) |

## 3. Infrastructure and operations

| # | Item | Why | Size |
|---|---|---|---|
| O1 | **Deployment setup**: no Dockerfile, platform config or deploy pipeline exists. Choose a host for the API, worker (`src/worker.ts`, a separate process) and web; add Dockerfiles or platform config; run migrations as a release step | Nothing can be deployed repeatably | M |
| O2 | **Staging environment** mirroring production, with Paystack test keys, used for every release | No place to test before live | M |
| O3 | **Managed Postgres with PostGIS + Redis**, TLS CA set (`DB_SSL_CA`), Redis password | Required by the code | S |
| O4 | **Error tracking and logs**: no Sentry or structured logging exists. Add error reporting for API, worker and web; ship logs with PII redaction | Can't see production failures | S |
| O5 | **Alerting** (launch-gates #28): webhook failures, outbox `FAILED` rows, stuck `SEARCHING_RUNNER` jobs, refund mismatches, 5xx rate, health 503 | Money and orders fail silently | M |
| O6 | **Backups + restore drill** (launch-gates #27) | Data loss | S |
| O7 | **Production secrets** (launch-gates #26). The API now refuses to boot without them | Boot fails otherwise | S |
| O8 | **Paystack live setup**: live keys, webhook URL registered and tested end to end in staging with real cards, bank transfer and USSD | Payment paths are untested against real Paystack | S |
| O9 | **Termii sender ID approved** and OTP delivery tested on MTN, Airtel, Glo and 9mobile | Signup and PINs depend on SMS | S |
| O10 | **Push**: generate production VAPID keys; test on Android Chrome and iOS Safari (installed PWA) | Runner offer alerts depend on push | S |
| O11 | **Domain, HTTPS, CORS** (`CORS_ORIGIN`, `WEB_APP_URL`), `TRUST_PROXY_HOPS` matching the load balancer | Wrong values break login cookies and rate limits | S |
| O12 | **Push the fix-pass branch and get CI green on GitHub**: CI has never run (GitHub push access is missing) | No independent evidence the tests pass | S |

## 4. Quality gaps

| # | Item | Why | Size |
|---|---|---|---|
| Q1 | **Browser end-to-end tests** (e.g. Playwright) for: signup → order → pay (test card) → vendor accepts → runner delivers with PIN; refund; admin approves vendor | Web is unit-tested only; never run in a browser after the fix pass | M |
| Q2 | **API lint**: no ESLint config for `apps/api` | CI lint step is skipped for the API | S |
| Q3 | **Load test** of order creation, dispatch claim and webhook burst at expected lunch-time peak | Locks and waves have only been tested at unit scale | S |
| Q4 | **Security review/pen test** of auth, uploads, payments and admin before real money | The fix pass was self-reviewed | M |
| Q5 | **Accessibility pass** with a screen reader on the buyer checkout and runner job screens | Only code-level fixes were made | S |
| Q6 | **Pilot run**: one zone, 3–5 vendors, 5–10 runners, staff-only buyers for 1–2 weeks with real money in small amounts | Finds real-world gaps the tests can't | — |

## 5. Suggested order

1. **Decisions D1–D8** (founder, now) and legal gates in parallel (counsel).
2. **Deployability**: O1–O4, O7, O11, O12, Q2.
3. **Money**: E3, E4, then E1/E2/E5 once D3/D4 are approved; O8.
4. **Operations**: E15 minimum set, O5, O6, E16, D8.
5. **Product gaps**: E7 decision, E8–E13.
6. **Prove it**: Q1, Q3, Q4, Q5, then the Q6 pilot.
7. Go live when sections 1–4 and launch-gates.md are closed.
