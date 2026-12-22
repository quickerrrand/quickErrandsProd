# Security, Privacy, Financial Controls, and Safety

**Status:** Security requirements for the QuickErrand backend. Partly implemented; this document is not proof of security (see [STATUS.md](STATUS.md) and the pre-launch threat review below).

## Security objectives and trust boundaries

Protect buyer, vendor, runner, and operational accounts; prevent unauthorized orders, data disclosure, payment/ledger tampering, double assignment, and unsafe task dispatch. Treat browser/mobile clients, user-submitted addresses/instructions/files, vendor availability, runner GPS, push/SMS delivery, and PSP webhook delivery as untrusted until validated. PostgreSQL 16 is the source of domain truth; payment/provider truth requires authenticated server-side verification and reconciliation.

## Identity, Authentication, and RBAC Architecture

1. **Password Hashing:** Argon2id with strict parameters (Memory: 64MB, Iterations: 3, Parallelism: 4). Plaintext passwords never touch logs or persistent storage.
2. **JWT Lifecycle & Token Rotation:**
   - **Access Token:** Short-lived (15 minutes), containing account ID, email, active role, and granted scopes.
   - **Refresh Token:** Random token stored hashed in PostgreSQL, sent only in an HttpOnly cookie, rotated on every refresh. Each session (device) has its own token family; presenting an already-rotated token is treated as reuse and revokes that family. Tokens are **not** IP-bound (mobile IPs change). Password reset and account suspension revoke all sessions and disconnect sockets.
3. **Role-Based Access Control (RBAC):**
   - Five distinct roles: `BUYER`, `RUNNER`, `VENDOR_OWNER`, `VENDOR_STAFF`, `SUPER_ADMIN`.
   - Users may hold multiple roles but execute requests within an active role context.
   - Enforced via `@Roles()` decorator and NestJS `RolesGuard`.
4. **Vendor Multi-Tenant Isolation:**
   - Vendor operations enforce `VendorMembershipGuard`. A store owner or staff member is strictly restricted to orders, catalog items, and settings belonging to their verified `vendorId`.
   - Direct object references (IDOR) are prevented: passing an arbitrary `vendorId` or `orderId` returns `403 Forbidden` if the caller lacks active store authorization.
5. **Cooking Gas Specialist Gating:**
   - General runner signup interest is **never** eligibility. Eligibility is per service (`eligibleServices`). Gas additionally needs an approver, an evidence document (private storage) and an expiry; it lapses automatically at expiry.
   - Dispatch filters runners by service eligibility in the query; the gas service itself stays disabled unless `ENABLE_GAS_SERVICE=true`.

## Storage Security: Cloudflare R2 (private) + ImageKit (public)

1. **Segregated Bucket Policy:**
   - **Public images (ImageKit):** Menu photos, store banners, avatars. Uploads use server-issued ImageKit auth parameters after validating MIME type and size (≤ 5 MB).
   - **Private R2 bucket:** Runner student IDs/NIN, vendor CAC documents and gas evidence. The server chooses bucket and key (`POST /uploads/presign`), keys include uploader id + random UUID. Public access is disabled (`Block Public Access`). Viewing requires a 5-minute signed GET URL generated exclusively for authenticated Super Admins.
2. **Payload Protection:**
   - **Not yet built:** magic-byte/content inspection and malware scanning of uploaded files. Presigned uploads only validate declared MIME type and size, so a post-upload scan is required before launch.
   - Files are stored with UUID keys (`uuid.webp`) to prevent directory traversal or file overwrites.

## Payments, wallets, and ledger safeguards

- Use hosted/tokenized PSP checkout; never store raw card PAN/CVV. Do not hold credentials or imply QuickErrand is a bank, escrow agent, or authorized e-money issuer.
- Authenticate webhooks with provider signature/secret, timestamp/replay controls and idempotent event IDs; verify transaction status/amount/currency server-side. A redirect, screenshot, or client status is not proof.
- All order, payment, refund, tip, earning and payout commands use scoped authorization and idempotency. Ambiguous provider results are queried/reconciled before repeating a non-idempotent action.
- Maintain append-only balanced double-entry financial records. Derive account displays from posted ledger entries; no mutable wallet balance as source of truth. Separate clearing, merchant payable, platform revenue/fees, runner payable, tips, refunds, chargebacks, buyer-credit liability, and payout-in-transit accounts.
- Buyer refund history must state destination and real status. Do not force original-method refunds into credits. Treat buyer credits as **disabled** pending legal/PSP approval; review whether a closed-loop promotional/refund credit constitutes stored value or another regulated product. No top-ups, transfers, or cash-out in MVP absent a separate authorized arrangement.
- Runner Wallet is an earnings/payout view. Distinguish pending, payable, payout-processing, paid, failed and reversed. Do not represent an internal payable as bank-held available cash. A timeout is not success; reconcile provider reference before retry. Failure/reversal remains an obligation and is posted as a new journal event.
- 100% runner-tip promise requires QuickErrand to absorb payment processing cost or a clearly approved/disclosed alternate. Tip only the verified fulfilled assignment; prevent duplicate and post-completion repeat charges.
- Reconcile buyer charge vs order amount, vendor allocation vs PSP settlement, runner/tip obligations vs payouts, and refunds/chargebacks vs bank/provider results. Alert finance operations on differences; no silent adjustment.

CBN materials describe mobile-money and stored-value wallet arrangements in the regulated payment ecosystem; product legal classification must be confirmed for the exact credit/payout arrangement. References: [CBN Framework and Guidelines on Mobile Money Services (2021)](https://www.cbn.gov.ng/out/2021/ccd/framework%20and%20guidelines%20on%20mobile%20money%20services%20in%20nigeria%20-%20july%202021.pdf), [CBN payments system supervision](https://www.cbn.gov.ng/PaymentsSystem/), [NDPC Nigeria Data Protection Act 2023](https://www.ndpc.gov.ng/ndp-act-2023/).

## Dispatch and fulfillment integrity

- Enforce a single active winner per delivery job in persistent storage with atomic compare-and-set; duplicate/stale offers cannot revive or displace a newer owner.
- Validate runner status, verification, service capability, transport, size/weight capacity, location freshness, time window and active workload on offer and acceptance.
- Do not reveal exact buyer address/phone to unassigned runners. Reveal the minimum operational detail after assignment; record sensitive access and limit retention.
- Verify pickup/drop-off PINs server-side, hash completion secrets at rest, rate-limit attempts, expire tokens, and define support recovery that does not let a runner self-confirm both sides.
- After custody transfer, cancellation/failure is a tracked return/recovery/dispute flow, not automatic completion/refund.
- Scheduled jobs and notifications are non-authoritative; handlers re-check state. Outbox/worker retry and replay must be safe.

## Gas safety/compliance gate

Before Gas Refill activation, have accountable qualified reviewers confirm applicable provider/station authorization, allowed service/transport method, campus access, vehicle/handling requirements, training, insurance/liability, emergency contact, cylinder inspection/rejection, measured refill and quote/payment policy, custody chain, incident and refund/dispute procedures. The exact individual-cylinder delivery arrangement must be assessed, not inferred from informal practice. Separate service-specific runner approval from normal delivery eligibility; if required evidence is missing or expired, do not dispatch.

## Application, data, and operations controls

- Validate inputs and perform server-side price calculation; use parameterized queries, output encoding, CSRF/origin protection, secure headers, rate limits, abuse monitoring and dependency updates.
- Store personal data, identity evidence, exact locations, messages and proof images only for stated purposes. Define data inventory, lawful basis, consent/notice where needed, access, retention, deletion, data-subject request and breach processes with privacy counsel.
- Attachments: private object store, extension/MIME/content validation, size limits, malware scanning strategy, scoped expiring links, and retention cleanup.
- Logs redact auth material, PSP secrets, full bank details, PINs, ID documents and precise address/location. Metrics should not expose personal information.
- Secrets are managed outside source control; separate development, staging and production accounts/data. Backups encrypted, access-controlled, restoration-tested.
- Incident playbooks cover PSP outage, wrong/double charge, account compromise, lost package, runner safety incident, gas leak/cylinder incident, provider outage, data breach, and erroneous payout.

## Pre-launch threat review

Run a documented threat model and authorization matrix; test BOLA/IDOR, role escalation, webhook forgery/replay, checkout amount tampering, stale quote reuse, double runner acceptance, duplicate refund/payout, PIN guessing, location disclosure, attachment abuse, staff misuse, account farming, buyer/vendor collusion, and mobile offline retry. Track owner and remediation; do not treat this document as proof of security.
