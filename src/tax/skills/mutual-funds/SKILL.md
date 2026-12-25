---
name: mutual-funds
description: Tax on equity and debt mutual funds, SIP lots
---

## Use when
Questions about tax on mutual funds or SIPs.

## Needs
Whether the fund is equity or debt, and each purchase date.

## Rule
- Equity funds (at least 65% in Indian listed shares) are taxed like shares: 20% up to 12 months, then 12.5% above ₹1,25,000 a year (sections 196 and 198).
- A fund with more than 65% in debt, bought on or after 1 April 2023, is always taxed at slab rates however long it is held (section 76).
- Every SIP instalment is its own purchase with its own holding period.

## Call
`get_portfolio` for the lots, `compute_tax` with `long_term_equity_gain`, `short_term_equity_gain` or `debt_fund_gain`.

## Example
A SIP bought in January and sold the next February: the first instalment is long term and the later ones are still short term.

## Common mistakes
- Assuming the whole SIP turns long term together.
- Expecting a lower rate on debt funds after some years.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 76, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-76-106
- Section 196, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-196-78
- Section 198, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-198-78
