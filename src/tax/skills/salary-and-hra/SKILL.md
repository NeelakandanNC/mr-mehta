---
name: salary-and-hra
description: Salary, standard deduction, HRA, professional tax
---

## Use when
Questions about payslips, HRA or the standard deduction.

## Needs
Yearly salary before deductions. For the old regime, the HRA exemption shown on the payslip and professional tax paid.

## Rule
- Standard deduction: ₹75,000 in the new regime, ₹50,000 in the old, never more than the salary (section 19).
- Professional tax is deductible only in the old regime.
- HRA exemption (Schedule III) is only for the old regime.

## Call
`compute_tax` with `annual_salary`, and `hra_exempt` or `professional_tax` if stated. Do not work out the HRA exemption yourself. Ask for the figure from the payslip.

## Example
Salary ₹20,00,000 in the new regime: ₹19,25,000 taxable, tax ₹1,92,400 with cess.

## Common mistakes
- Entering take-home pay as salary. Use the figure before deductions.
- Using the full HRA received instead of the exempt part.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 19, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-19-206
- Section 202, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-202-78
