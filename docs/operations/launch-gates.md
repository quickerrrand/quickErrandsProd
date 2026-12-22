# Launch Gates

Hard gates before **real users or real money**. Every gate is **Open** until the named owner records evidence (document, link, date). Legal items need confirmation by Nigerian counsel; nothing here is legal advice. Technical deploy steps: [launch-readiness.md](launch-readiness.md). Build status: [STATUS.md](../STATUS.md).

| # | Gate | Owner | Status |
|---|---|---|---|
| **Privacy (NDPA 2023 / NDPC)** | | | |
| 1 | Final privacy notice published and linked at signup | Founder + counsel | Open |
| 2 | DPIA covering live location tracking and identity documents (NIN, student ID) | Founder + counsel | Open |
| 3 | Data Protection Officer appointed | Founder | Open |
| 4 | NDPC registration / filing, if QuickErrand is a data controller of major importance | Counsel | Open |
| 5 | Retention schedule (location, chat, IDs, orders, financial records) implemented | Eng + counsel | Open |
| 6 | Breach response procedure (72-hour NDPC notification) | Founder | Open |
| 7 | Lawful basis for cross-border transfer (hosting, Paystack, ImageKit, Cloudflare, Termii) | Counsel | Open |
| **Payments (CBN)** | | | |
| 8 | No custody of customer funds; no buyer wallet/credits/top-ups | Founder + counsel | Open |
| 9 | PSP model confirmed in writing with Paystack (merchant model, refunds, transfers/payouts) — see ADR-0006/0007 | Founder | Open |
| 10 | Paystack live keys set and webhook URL `https://<api-domain>/api/v1/payments/webhook` registered and tested | Eng | Open |
| **Consumer protection (FCCPC)** | | | |
| 11 | Terms of service (buyer, versioned; acceptance recorded) | Counsel | Open |
| 12 | Refund and cancellation policy published | Founder + counsel | Open |
| 13 | Complaints contact (phone/email) and response timeline published | Ops | Open |
| 14 | All-in price shown before payment (no surprise fees at the last step) | Product | Open |
| **Campus & partners** | | | |
| 15 | Written permission from ABU (campus access, runner movement, branding) | Founder | Open |
| 16 | Vendor agreement signed by each vendor (commission, settlement, liability) | Founder + counsel | Open |
| 17 | Food safety: vendor NAFDAC registration / state food-handling permits as applicable | Ops + counsel | Open |
| 18 | Runner independent-contractor agreement; minimum age 18 enforced | Founder + counsel | Open |
| 19 | Runner accident / third-party insurance decision | Founder | Open |
| **Regulated services** | | | |
| 20 | Gas: NMDPRA permits for the station/provider, transport method approved, insurance, runner training. Service stays disabled (`ENABLE_GAS_SERVICE=false`) until closed | Founder + counsel | Open |
| 21 | Pharmacy: out of scope pending PCN/NAFDAC counsel review | Counsel | Open (out of scope) |
| **Tax** | | | |
| 22 | VAT/TIN registration and VAT base on fees confirmed by an accountant | Accountant | Open |
| **Package liability** | | | |
| 23 | Declared-value cap, prohibited items list, goods-in-transit cover decision | Founder + counsel | Open |
| **Fraud controls** | | | |
| 24 | Self-assignment blocked (buyer cannot run own order; vendor cannot run own deliveries) | Eng | Open (verify in staging) |
| 25 | Payout holds for new runners and disputed jobs (when payouts exist) | Eng + finance | Open |
| **Production operations** | | | |
| 26 | Production secrets set in the host secret store (not the repo): `JWT_SECRET`, `DATABASE_URL` or `DB_*`, `DB_SSL_CA`, `REDIS_URL`/`REDIS_PASSWORD`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_PRIVATE`, `IMAGEKIT_PRIVATE_KEY`, `VAPID_PRIVATE_KEY`, `TERMII_API_KEY`, `CORS_ORIGIN`, `WEB_APP_URL`; `ENABLE_PAYMENT_SIMULATION=false` | Eng | Open |
| 27 | Automated backups + a completed restore drill | Eng | Open |
| 28 | Monitoring and alerting (API errors, queue failures, webhook failures, payment/refund mismatches) with an on-call owner | Eng | Open |
