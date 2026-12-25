---
name: bonds
description: Tax on bond interest and on selling bonds
---

## Use when
Questions about bonds or debentures.

## Needs
Whether the bond is listed, purchase date, coupon and price.

## Rule
- Coupon interest is taxed at slab rates.
- Listed bonds held for more than 12 months: gains taxed at 12.5% (section 197). Up to 12 months: slab rates.
- Unlisted bonds and market-linked debentures: gains always at slab rates (section 76).
- TDS on interest from securities starts above ₹10,000 a year (section 393).

## Call
`compute_tax` with `other_long_term_gain` for listed bonds held long term. Recorded bond coupons are included on their own.

## Example
A listed bond sold after 2 years with a ₹40,000 gain: ₹5,000 tax, or ₹5,200 with cess.

## Common mistakes
- Using the ₹1,25,000 exemption. It is only for equity.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 197, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-197-78
- Section 76, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-76-106
- Section 393, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-393-6
