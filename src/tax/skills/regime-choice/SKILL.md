---
name: regime-choice
description: New or old regime, rebate, rates, marginal relief, how to switch
---

## Use when
Someone asks which regime to pick, how much tax they pay, or how to pay less.

## Needs
Yearly income by type, age, and for the old regime: section 123 payments, NPS, health insurance, home loan interest, HRA exemption.

## Rule
- The new regime applies unless the person opts out (section 202).
- New regime rates: up to ₹4 lakh nil, then 5% to ₹8 lakh, 10% to ₹12 lakh, 15% to ₹16 lakh, 20% to ₹20 lakh, 25% to ₹24 lakh, 30% above.
- A resident with total income up to ₹12 lakh gets a rebate of up to ₹60,000. Just above ₹12 lakh, the tax cannot exceed the income above ₹12 lakh (section 156).
- The new-regime rebate only covers tax at slab rates. Gains with their own rate are still taxed.
- The old regime has lower limits but allows most deductions. Its rebate is up to ₹12,500 when total income is up to ₹5 lakh.
- Without business income, the choice is made each year in the return. With business income, a person can go back to the new regime only once.

## Call
`compute_tax`. It compares both and shows what full deductions would do.

## Example
Salary ₹12,75,000: less ₹75,000 standard deduction is ₹12,00,000 taxable. The rebate brings new-regime tax to ₹0.

## Common mistakes
- Assuming deductions always help. For many salaries the new regime still costs less.
- Forgetting that gains count towards the ₹12 lakh limit.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 202, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-202-78
- Section 156, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-156-88
