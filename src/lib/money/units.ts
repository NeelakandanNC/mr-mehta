/** Units and unit prices keep 4 decimals, as mutual fund NAVs do: "12.5" -> 125000n. */
export function parseE4(input: string): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,4})\d*)?$/.exec(input.replace(/[₹,\s]/g, ""));
  if (!match) return null;
  return BigInt(match[1]) * 10000n + BigInt((match[2] ?? "").padEnd(4, "0"));
}

export function formatE4(value: bigint): string {
  const whole = (value / 10000n).toString();
  const rest = (value % 10000n).toString().padStart(4, "0").replace(/0+$/, "");
  return rest ? `${whole}.${rest}` : whole;
}

const divide = (a: bigint, b: bigint) => (a + b / 2n) / b;

/** units x price, rounded to the nearest paisa. */
export const costOf = (unitsE4: bigint, priceE4: bigint) => divide(unitsE4 * priceE4, 1_000_000n);
export const priceFrom = (paise: bigint, unitsE4: bigint) => divide(paise * 1_000_000n, unitsE4);
export const unitsFrom = (paise: bigint, priceE4: bigint) => divide(paise * 1_000_000n, priceE4);

/** "7.25" or "7.25%" -> 725. Rates above `max` (30% unless given) are taken as a mistake. */
export function parseRateBps(input: string, max = 3000): number | null {
  const match = /^(\d{1,2})(?:\.(\d{1,2})\d*)?%?$/.exec(input.trim());
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bps > 0 && bps <= max ? bps : null;
}
export const formatRate = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;
