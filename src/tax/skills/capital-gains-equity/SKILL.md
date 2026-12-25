---
name: capital-gains-equity
description: Tax on selling shares: short and long term, losses
---

## Use when
Questions about tax on selling listed shares.

## Needs
Buy date, sell date and gain for each lot.

## Rule
- Listed shares held for more than 12 months are long term (section 2(101)).
- Short term: 20% (section 196). Long term: 12.5% on the part above ₹1,25,000 a year (section 198). Both need securities transaction tax to have been paid.
- Short-term losses can be set against any capital gain. Long-term losses only against long-term gains (section 108). Unused losses carry forward for 8 years (section 111).
- Capital losses never reduce salary.
- The new-regime rebate does not cover these gains.

## Call
`compute_tax` with `short_term_equity_gain` or `long_term_equity_gain`. `get_portfolio` shows which lots are already long term.

## Example
Long-term gain ₹2,00,000 with other income above the exemption limit: ₹75,000 at 12.5% is ₹9,375, or ₹9,750 with cess.

## Common mistakes
- Taxing gains that are not sold. Only a sale is taxed.
- Treating each year's ₹1,25,000 as per share. It is per person for all equity.

## Sources
Income-tax Act, 2025 as amended by the Finance Act, 2026. Tax Year 2026-27.
- Section 196, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-196-78
- Section 198, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-198-78
- Section 108, Income-tax Act, 2025: https://www.incometaxindia.gov.in/w/section-108-103
- Section 111, Income-tax Act, 2025
