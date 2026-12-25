---
name: house-property
description: Rent received and home loan interest
---

## Use when
Questions about rental income or a home loan.

## Needs
Rent for the year, home loan interest paid, and whether the house is let out or lived in.

## Rule
- 30% of rent is taken off before tax, in both regimes (section 22).
- Interest on a home you live in: up to ₹2,00,000 a year, old regime only.
- In the old regime a house loss can reduce other income by up to ₹2,00,000 a year (section 109). The new regime does not allow this.
- Repaying the loan's principal can count under section 123 in the old regime.

## Call
`compute_tax` with `home_loan_interest` for a home lived in. Rent recorded as income is included on its own. Interest on a let-out house and municipal tax are not in the calculator yet, so say so.

## Example
Rent ₹3,00,000 a year: ₹2,10,000 is taxed.

## Common mistakes
- Claiming home loan interest for a lived-in home in the new regime.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 22, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-22-218
- Section 109, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-109-102
- Section 202, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-202-78
