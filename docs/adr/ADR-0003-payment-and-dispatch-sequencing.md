# ADR-0003: Payment and Dispatch Sequencing

- **Status:** Accepted as a product policy; PSP feasibility is a launch gate
- **Decision date:** 2026-10-21

> **Note (22 Dec 2026):** Superseded by [ADR-0006](ADR-0006-payment-capture-and-refunds.md) (proposed). Authorise-then-capture does not work for bank transfer/USSD, and the code captures on payment. This ADR is kept for history.

## Context

Charging before vendor confirmation risks payment for unavailable goods. Capturing before runner capacity is secured risks charging for a delivery that cannot be completed. Starting preparation before capture creates seller exposure. PSP actions cannot be made atomic with the application database.

## Decision

For vendor delivery: vendor confirms and buyer approves final quote; buyer authorizes payment; an eligible runner provisionally accepts without travelling; the PSP capture is verified; then assignment is confirmed and the vendor may prepare. Reconfirm the runner near readiness before travel. For pickup: capture after vendor confirmation and before preparation. For custom errands: quote and authorization precede dispatch; capture after a valid runner is provisionally secured.

Provider operations use an idempotent saga with durable intent, authenticated callbacks or authoritative queries, append-only financial entries, and reconciliation. If the chosen PSP cannot support authorization/capture under the approved marketplace terms, do not silently change the sequence: approve a documented capture-after-vendor-confirmation fallback with transparent no-runner/refund policy before launch.

## Alternatives and trade-offs

- **Immediate capture after vendor confirmation:** simpler and may fit more PSPs, but requires a clear refund path when matching fails.
- **Capture only after delivery:** protects buyers but increases seller/runner risk and may not fit PSP marketplace terms.
- **Accepted authorization then capture after provisional runner acceptance:** minimizes premature charges and seller exposure, but depends on authorization windows, provider capabilities, and reliable runner re-confirmation.

## Consequences and revisit conditions

The database records payment and dispatch separately; no code assumes a provider callback is synchronous. Provider sandbox and contract tests must prove the selected path before real orders. Scheduled jobs must not hold an unsupported authorization for days; revalidate and authorize/capture near the service window.
