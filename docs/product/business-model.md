# Business Model

**Status:** Proposed – owner decision. All numbers are **seed values of the versioned pricing policy, pending owner approval**. Not a tariff.

## Seed fees

| Fee | Seed value | Paid by → to |
|---|---|---|
| Delivery fee | ₦500 for the first 2 km, then ₦100 per 500 m | Buyer → runner (85%) + platform (15%) |
| Service fee | 5% of item subtotal, min ₦100, max ₦500 | Buyer → platform |
| Vendor commission | 10% of item subtotal | Vendor → platform (deducted from vendor proceeds) |
| VAT | 7.5% (taxable base to be confirmed by accountant) | Buyer → platform → FIRS |
| Tip | Optional, default ₦0 | Buyer → runner (100%) |

## Worked example: ₦1,000 food order, 1.5 km, no tip

| | Amount |
|---|---|
| Items | ₦1,000.00 |
| Delivery (≤ 2 km) | ₦500.00 |
| Service fee (5% = ₦50 → minimum) | ₦100.00 |
| VAT 7.5% on service fee *(assumed base)* | ₦7.50 |
| **Buyer pays** | **₦1,607.50** |
| **Vendor receives** (₦1,000 − 10%) | **₦900.00** |
| **Runner earns** (₦500 × 85%) | **₦425.00** |
| Platform gross (₦100 service + ₦100 commission + ₦75 delivery share) | ₦275.00 |
| Paystack fee (≈1.5%; ₦100 flat waived under ₦2,500 — confirm current pricing) | ≈ ₦24.11 |
| VAT to remit | ₦7.50 |
| **Platform net** (before refunds, support, marketing) | **≈ ₦250.89** |

The buyer pays 61% on top of the food price on a small order; the vendor gives up 10%. Platform gross (₦275) is 27.5% of the item value, or 17% of what the buyer pays.

## Risks

- **Fee stacking:** delivery + minimum service fee + VAT feel large on ₦500–₦1,500 student baskets → low conversion, buyers walk to the vendor instead.
- **Seasonality:** campus is empty during holidays and strikes (ASUU); revenue can drop to near zero for months while fixed costs continue.
- **Vendors without acquisition cost:** vendors already have walk-in student customers; a 10% commission on orders they would have got anyway invites off-platform deals and price inflation on the app.
- **Self-dealing / collusion:** runners or vendors placing fake orders, runners accepting their own or friends' orders to farm earnings or promotions.
- **Refund drag:** capture-then-refund (ADR-0006) costs Paystack fees on cancelled orders.

## Options

| Option | Pros | Cons |
|---|---|---|
| **All-in fee** (one "delivery & service" line, VAT included) | Simple, FCCPC-friendly price display, less sticker shock | Less transparent split; must still itemise VAT on receipt |
| **No vendor commission during pilot** | Easy vendor sign-up; no off-platform incentive | Platform earns only from buyer fees; harder to add later |
| **Zone pricing** (flat fee per campus zone instead of per-500 m) | Predictable for students; easier to explain | Less fair for edge cases; needs zone polygons |
| **Tiered KYC** (phone-verified buyers order small baskets; ID needed above a limit) | Lower signup friction; fraud limited by caps | More rules to build and explain |
| Lower minimum service fee (e.g. ₦50) | Helps small baskets | Lower margin per order |

## Owner decisions needed

Final fee values, VAT treatment (on top vs included), pilot commission, who bears Paystack fees on refunds, payout schedule (ADR-0007), custom-errand estimate cap.
