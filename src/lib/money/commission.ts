/**
 * What fund houses paid distributors in 2025-26: 82 paise a year on average for
 * every ₹100 sold through them. Cafemutual's analysis of 44 fund houses' disclosures.
 */
export const COMMISSION = {
  bps: 82,
  totalCrore: "22,370",
  sourceUrl:
    "https://cafemutual.com/news/industry/39457-mutual-fund-industry-pays-rs-22370-crore-in-distributor-commissions-in-fy26",
};

const SCALE = 1_000_000n;

/**
 * One amount left alone for some years, with and without a yearly commission taken
 * from its value. `paid` is what the seller received; the rest of the gap is growth
 * that the commission would have earned.
 */
export function commissionCost(principal: bigint, years: number, growthBps: number, commissionBps: number) {
  let without = principal * SCALE;
  let after = without;
  let paid = 0n;
  for (let year = 0; year < years; year++) {
    without += (without * BigInt(growthBps)) / 10_000n;
    after += (after * BigInt(growthBps)) / 10_000n;
    const cut = (after * BigInt(commissionBps)) / 10_000n;
    after -= cut;
    paid += cut;
  }
  const paise = (scaled: bigint) => (scaled + SCALE / 2n) / SCALE;
  return { without: paise(without), after: paise(after), lost: paise(without) - paise(after), paid: paise(paid) };
}
