# Super Admin Dashboard Progress

Module-by-module status lives in [STATUS.md → Admin modules](STATUS.md#admin-modules). This file only records admin-specific notes.

## Notes

- Live modules call `/api/v1/admin/*`. Every mutation requires `SUPER_ADMIN`, a `reasonCode` and a `note` (≥ 10 characters) and writes an audit row in the same transaction.
- Modules marked "Not built" are disabled in the UI; earlier mock screens for them are not evidence of functionality.
- Only one admin role (`SUPER_ADMIN`) exists. Granular roles, campus scoping and MFA are not built.
- Pricing policies need approval by a second admin (approver ≠ creator) and apply only to future quotes.
- Runner gas eligibility is per-service, with evidence document, expiry and approver recorded. It does not imply any NMDPRA or other regulatory clearance; see [launch gates](operations/launch-gates.md).
- Pharmacy is out of scope and has no admin module.
- The audit log is append-only by application convention, not tamper-proof.

Earlier versions of this file claimed all 17 modules complete, 9 roles, an "immutable" audit log, NMDPRA/PCN gating and specific test counts. Those claims were inaccurate and have been removed.
