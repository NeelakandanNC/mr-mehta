---
name: tds-and-advance-tax
description: TDS, advance tax dates, refunds
---

## Use when
Questions about tax already deducted, advance tax or refunds.

## Needs
Total tax for the year and tax already deducted.

## Rule
- Advance tax is due when the tax left after TDS is ₹10,000 or more in the year (section 404).
- Pay at least 15% by 15 June, 45% by 15 September, 75% by 15 December and 100% by 15 March (section 408).
- More TDS than tax means a refund through the return.

## Call
`compute_tax` with `tds_paid`. The card shows what is still to pay or refunded.

## Example
Tax ₹1,92,400 and TDS ₹1,50,000 leaves ₹42,400, so advance tax applies.

## Common mistakes
- Forgetting tax on gains and freelance income, where nobody deducts it.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 404, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-404-6
- Section 408, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-408-6
- Section 393, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-393-6
