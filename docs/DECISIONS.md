# Product and Architecture Decisions

This log separates user-approved product requirements from technical recommendations and items still awaiting explicit approval. An entry marked “approved” records product intent—not compliance clearance, provider capability, operational readiness, or implementation completion. Use an ADR for consequential technical decisions. ADRs: [0001 modular monolith](adr/ADR-0001-modular-monolith.md), [0002 service-specific workflows](adr/ADR-0002-service-specific-workflows.md), [0003 payment/dispatch sequencing](adr/ADR-0003-payment-and-dispatch-sequencing.md) (superseded by 0006 if approved), [0004 wallet/financial boundaries](adr/ADR-0004-wallet-financial-boundaries.md), [0005 frontend stack](adr/ADR-0005-frontend-stack-and-structure.md), [0006 payment capture and refunds](adr/ADR-0006-payment-capture-and-refunds.md) (Proposed), [0007 runner payouts](adr/ADR-0007-runner-payouts.md) (Proposed). Build status: [STATUS.md](STATUS.md).

## Approved product requirements

| Decision | Current direction | Qualification |
|---|---|---|
| Product shape | Campus vendor marketplace plus custom task fulfillment | Service-first public experience; not only two generic screens |
| Service catalog | Food & Drinks, Groceries & Shops, Send Package, Custom Errand, Cooking Gas Refill, Laundry & Dry Cleaning | Five intended MVP services; Gas is hard-gated; Laundry later |
| Gas service | Include in intended MVP scope | Not orderable until provider, transport, legal/regulatory, safety, insurance, campus and operations gates are evidenced; otherwise four services are activated |
| Gas runner enrollment | Signup can ask if runner is interested in applying for gas collection/return work | Interest is not qualification or automatic access; separate capability review and job-time eligibility required |
| Laundry | Deferred release | Architecture accommodates two custody legs, but do not publicly enable by default |
| Main business models | Vendor-backed commerce/specialist providers and task-based services | Do not confuse architecture models with student-facing services |
| Runner assignment | Automatic, preferred runner, or open request where supported | System fee only, no bidding; one atomic winner; preference acceptance not guaranteed |
| Timing | ASAP or scheduled service windows where feasible | No false exact-minute guarantee or long-lived runner reservation |
| Commerce | Vendor sets goods/service prices; buyer explicitly approves amount/term changes | Structured expiring quote, never chat-only price changes; no runner-funded purchase |
| Wallet navigation | Buyer: Home/Orders/Wallet/Messages/Profile; Runner: Dashboard/Jobs/Wallet/Messages/Profile | Role-specific views; responsive usability still needs design validation |
| Buyer Wallet | Refund history/status, original-method refund where supported; credits only under approved model | No forced refund-as-credit, top-ups, transfers, or unrestricted cash-out |
| Runner Wallet | Pending/available earnings, tips, payouts and transaction history | Separate from buyer credits; displayed obligation is not proof of bank settlement |
| Codebase inspiration | Use Prechop only as reference for clean file/folder organization, component conventions, design-system structure, readability | Do not copy product functions, source code, naming/brand assets, or assume its architecture is automatically right |
| Checkout architecture | Approved hybrid model | Dual checkout modes determined by structured vendor and order eligibility data: (A) Express Checkout ("Pay ₦X" + auto-acceptance) for eligible Food & Drinks vendors with fixed pricing, auto-acceptance enabled, "Open" status, and runner capacity; (B) Manual Confirmation ("Submit order request" → vendor review → buyer approves revisions → payment) for Groceries & Shops, manual kitchens, and price-revision items. Pickup orders are strictly isolated from runner dispatch. |

## Accepted technical direction / recommendations

| Backend architecture | Accepted direction | NestJS + TypeScript modular monolith (`apps/api`), shared domain capabilities, distinct service workflows, separate durable background worker process; avoid premature microservices |
| Persistence | Accepted direction | PostgreSQL 16 + PostGIS 3 for transactional, financial, and spatial constraints; reviewed additive migrations |
| Async and queues | Accepted direction | Redis 7 + BullMQ for queues and distributed locking; transactional outbox for reliable async event delivery |
| Storage | As implemented | Cloudflare R2 via the S3 API (`@aws-sdk/client-s3`) for private files (identity, vendor and gas evidence) with short-lived presigned URLs; ImageKit for public images (catalog, avatars). MinIO in docker-compose is optional and not wired into the code |
| API/web stack | Accepted direction | TypeScript, Next.js web (`apps/web`), NestJS API (`apps/api`), Docker Compose containerization |
| Runner surface | Recommended, not final | React Native/Expo Android-first; native capability adds permission and release overhead but supports field-work requirements |
| Web styling | Approved | Tailwind CSS with shared semantic tokens and solid-colour UI surfaces; do not reproduce Prechop appearance; see ADR-0005 |
| Data and time | Recommended standard | Integer minor units and explicit currency; UTC instants plus named `Africa/Lagos` timezone for scheduled windows |
| Financial record | Recommended | Append-only balanced double-entry journal; provider and bank reconciliation; ledger-derived views, not mutable balances |
| Wallet boundary | Product split approved; financial model unresolved | Buyer credits and runner payables are separate legal/accounting concepts. Internal records do not imply QuickErrand holds customer funds or may issue e-money. |
| Implementation priority | Approved direction (superseded in practice) | Non-financial backend first was the plan; a Paystack checkout/refund adapter was nevertheless built (untested in production, ADR-0006). Vendor settlements, runner payouts and wallet custody remain not built (ADR-0007). Test-only simulation via `ENABLE_PAYMENT_SIMULATION`. |

| Gas runner eligibility | As implemented | Per-service eligibility (`eligibleServices`) plus gas-specific evidence document, approver and expiry; gas is eligible only while unexpired. Not a regulatory clearance |
| Campus scope | Pilot | ABU Samaru only; ABU Kongo is roadmap only |
| Pharmacy | Out of scope | Not offered (including OTC) pending PCN/NAFDAC counsel review; server rejects it |

## Proposed – needs owner approval

| Topic | Proposal | Reference |
|---|---|---|
| Fees | Seed pricing policy: delivery ₦500 (first 2 km) + ₦100 per 500 m; service fee 5% (₦100–₦500); vendor commission 10%; platform delivery share 15%; VAT 7.5%. **Seed values, pending owner approval** | [business model](product/business-model.md) |
| Payment sequencing | Capture on payment, refund to original method on cancel/no runner | [ADR-0006](adr/ADR-0006-payment-capture-and-refunds.md) |
| Runner payouts | Scheduled automatic PSP transfers, no withdrawal fee | [ADR-0007](adr/ADR-0007-runner-payouts.md) |
| Custom errand item costs | Buyer-declared estimate, capped (cap value open) | [order workflows](architecture/order-workflows.md) |
| Launch gates | Legal/compliance/ops checklist | [launch gates](operations/launch-gates.md) |

## Decisions requiring approval before implementation

1. **Exact MVP launch definition:** five services in intended MVP, with Gas unavailable until all gates pass, or four active services at first public release with a later fifth activation. Recommendation: preserve five in product scope but treat gas activation as independent; launch four if the gate is incomplete.
2. **Gas transport eligibility:** whether student runners can ever qualify; acceptable vehicle/mode, training, inspection, insurance/liability, partner supervision, permit/authorization, and evidence owner. Signup interest alone is insufficient.
3. **Gas fulfillment and quote:** station-operated vs QuickErrand partner, cylinder inspection/rejection process, actual refill weight, quote maximum, capture/refund/price adjustment, receipt and chain-of-custody responsibilities.
4. **Wallet legal/PSP model:** classify buyer credits and runner payouts with Nigerian counsel and the selected CBN-authorized provider; establish custody/settlement account, safeguarded funds if applicable, KYC/limits, refund destinations, credit expiry/redemption/transferability, statement/complaints, fees, and reconciliation. A PSP's payment processing capability must not be assumed to authorize QuickErrand to issue stored value. Relevant starting point: [CBN Framework and Guidelines on Mobile Money Services (2021)](https://www.cbn.gov.ng/out/2021/ccd/framework%20and%20guidelines%20on%20mobile%20money%20services%20in%20nigeria%20-%20july%202021.pdf); obtain current advice for the proposed product.
5. **Payment provider/merchant model:** marketplace agreement, authorization/capture windows, split/subaccount allocation, provider settlement timing, chargeback, partial/full refunds, runner payouts and processing costs.
6. **Payout availability:** when runner funds move pending → payable; whether provider settlement or elapsed dispute period is a prerequisite; failure/reversal timeline and support owner.
7. **Tip policy:** affirm QuickErrand absorbs processing fee to deliver 100% of tip or approve another clearly disclosed outcome; checkout vs post-delivery; cancellation/refund rules.
8. **Cancellation/compensation:** buyer/vendor/runner treatment at each stage, including after goods/package/cylinder custody and provider/runner fault.
9. **Release line:** single-vendor cart is current MVP default; decide if/when multi-vendor is separately authorized. Do not bring the blueprint’s controlled two-vendor proposal into MVP implicitly.
10. **Service policies:** exact zones/hours, pickup eligibility per service, guest browsing/authentication, package content/size/high-value rules, custom task taxonomy and review ownership, grocery units/substitutions, scheduled cutoff/horizon.
11. **Operating model:** vendor/runner verification requirements and age policy, support hours, incident escalation, campus access/rider restrictions, admin permissions and finance dual control.
12. **Technical stack and repository layout:** confirm workspace tool, hosting/data region, maps, messaging, storage, CI/CD, migration process and whether proposed Next/Nest/Expo components match team capability.
13. **Privacy/legal:** applicable Nigeria Data Protection Act obligations, privacy notice/lawful basis, retention/deletion, data-subject and breach procedures; contracts and consumer terms reviewed by qualified counsel.

## Source-of-truth and conflict policy

For current MVP intent, [mvp-scope.md](product/mvp-scope.md) and this log supersede earlier release statements in the master blueprint. The blueprint addendum states this precedence while retaining its detailed historical design. Technical recommendations in architecture docs remain proposals until approved via this log/ADR. On each decision, update scope, flows, state model, data/API contract, security and testing docs together. Never silently resolve legal, financial or operational unknowns in code.
