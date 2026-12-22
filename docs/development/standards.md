# Development Standards

These standards apply to all code in `apps/api` and `apps/web`. They describe the target; for what is actually built see [STATUS.md](../STATUS.md). See [architecture](../architecture/architecture-baseline.md), [security](../SECURITY.md), and [testing strategy](../TESTING_STRATEGY.md).

## Code and module boundaries

- TypeScript strict mode; narrow domain types and explicit module interfaces.
- Keep business rules in domain services/workflows, not UI components/controllers. Service-specific workflows remain distinct; shared operations use explicit interfaces.
- Validate untrusted inputs at every boundary. Price, permissions, service eligibility, status transitions, payment evidence, assignment ownership, and payout values are server-controlled.
- Keep components small, cohesive, named for their responsibility; prefer clear verb phrases and explicit state names over clever abstractions. Avoid oversized files, hidden side effects, duplicated business logic, and `any` without a documented reason.
- Web styling uses Tailwind CSS with the shared semantic tokens in the [design system](../design/design-system.md) (ADR-0005); no inline business styling drift or copied external brand assets. Keep buyer/vendor/runner/admin surface behavior consistent where appropriate.
- Do not claim code exists based on planning docs. Update docs when behavior materially changes.

## API, authorization, and privacy

- Use versioned API contracts, schemas, stable actionable errors, request/correlation IDs, and idempotency keys for financial/order/dispatch commands.
- Check actor and resource scope for every request, including nested vendor, order, message, attachment, runner offer, wallet, and admin resource. A hidden UI control is not access control.
- Exact buyer address/contact is available only to the assigned runner and relevant parties when needed. Keep location collection bounded to purpose and retention; redact sensitive values from logs.
- Store proof/document images privately with format/size validation, malware scanning strategy, scoped expiring access and deletion/retention rules.
- Never commit secrets or use production credentials in local development/tests. Avoid exposing payment tokens, bank details, identity documents, or PINs.

## Money and state

- Store currency explicitly; use integer minor units, never binary floats for financial amounts. Version pricing policies and quote snapshots; show every charge before commitment.
- Provider webhook/server-side verification is authoritative; a browser redirect or screenshot is not payment evidence.
- Use append-only balanced ledger postings; corrections/refunds/reversals are new entries. Distinguish authorization, capture, provider settlement, platform liability, runner earnings and payout completion.
- Buyer credits, if legally and commercially approved, are isolated from refunds and runner balances. No top-ups/transfers/withdrawals without a separate approved model.
- Keep payment, vendor confirmation, dispatch, service fulfillment, refund, runner earnings and payout histories separate. No mutable historical order/financial rewrite.
- Durable jobs use outbox intents, idempotent handlers, retry/backoff, state recheck and operator alert. Avoid fire-and-forget side effects for payment, dispatch, refund, payout or scheduling.

## Persistence and delivery

- Use reviewed, additive and recoverable migrations; database constraints enforce unique provider references, allowed relationships, and single active assignment where possible.
- Justify indexes with the actual access query; inspect query plans when runtime exists. Don't report unexecuted performance assumptions as verified.
- Keep API changes backward-compatible where possible; document breaking changes and migration/rollback steps.
- Make provider adapters replaceable and distinguish sandbox/test doubles from live integrations.
- Apply feature flags by environment, service and zone. Disable risky service behavior safely without deleting financial/order history.

## Planning and review

- Deliver vertical slices with roles, transitions, failure handling, support ownership, telemetry and rollout criteria.
- Require ADRs for module boundaries, wallet/ledger/PSP contracts, scheduling/payment sequencing, data retention, specialist eligibility, and other hard-to-reverse choices.
- Review all material admin policy changes, audit actor/target/reason/before-after, and use dual control for sensitive thresholds where approved.
- Report actual checks run and evidence. Do not claim unrun tests, successful runtime behavior, legal approval or provider capability.
