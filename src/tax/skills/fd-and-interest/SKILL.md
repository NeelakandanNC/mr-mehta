---
name: fd-and-interest
description: Tax and TDS on FD and savings interest
---

## Use when
Questions about FD interest, savings interest or TDS by a bank.

## Needs
FD amount, rate, dates and how interest is paid.

## Rule
- Interest is added to income and taxed at slab rates. For an FD that pays at maturity, the calculator counts the interest earned in each year.
- A bank deducts TDS when interest passes ₹50,000 in a year, or ₹1,00,000 for people aged 60 and above (section 393).
- TDS is not extra tax. It is adjusted in the return.
- Old regime only, section 153: up to ₹10,000 of savings account interest, or ₹50,000 of any deposit interest from age 60.

## Call
`get_portfolio` for maturity amounts, `compute_tax` for the tax. Recorded FDs are included on their own.

## Example
₹10,00,000 at 7% paid yearly earns ₹70,000 in a full tax year, so the bank is likely to deduct TDS.

## Common mistakes
- Thinking there is no tax because no TDS was deducted.
- Recording FD interest as income as well as adding the FD, which counts it twice.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 393, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-393-6
- Section 153, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-153-90
