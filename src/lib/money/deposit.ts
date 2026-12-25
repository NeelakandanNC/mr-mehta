import { addDays, addMonths, daysBetween } from "@/lib/date";

export type Frequency = "monthly" | "quarterly" | "half_yearly" | "yearly" | "at_maturity";

const MONTHS: Record<Frequency, number> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
  at_maturity: 0,
};

export type Deposit = {
  principal: bigint;
  rateBps: number;
  startOn: string;
  maturesOn: string;
  /** "at_maturity" means interest stays in the deposit and compounds. */
  payout: Frequency;
  compounding: Frequency;
};

const SCALE = 1_000_000n;

/** Simple interest by days on a 365-day year, the way banks quote part periods. */
export function simpleInterest(paise: bigint, rateBps: number, days: number): bigint {
  return (paise * BigInt(rateBps) * BigInt(days) + 1_825_000n) / 3_650_000n;
}

/** What the deposit is worth on a date, never counting past maturity. */
export function depositValue(d: Deposit, on: string): bigint {
  if (on <= d.startOn || d.payout !== "at_maturity") return d.principal;
  const end = on < d.maturesOn ? on : d.maturesOn;
  const step = MONTHS[d.compounding];
  let value = d.principal * SCALE;
  let from = d.startOn;
  if (step > 0) {
    for (let n = 1; addMonths(d.startOn, n * step) <= end; n++) {
      value += (value * BigInt(d.rateBps) * BigInt(step)) / 120_000n;
      from = addMonths(d.startOn, n * step);
    }
  }
  value += (value * BigInt(d.rateBps) * BigInt(daysBetween(from, end))) / 3_650_000n;
  return (value + SCALE / 2n) / SCALE;
}

/** Interest earned from the start of `from` to the end of `to`. */
export function interestBetween(d: Deposit, from: string, to: string): bigint {
  const start = from > d.startOn ? from : d.startOn;
  const dayAfter = addDays(to, 1);
  const end = dayAfter < d.maturesOn ? dayAfter : d.maturesOn;
  if (start >= end) return 0n;
  if (d.payout === "at_maturity") return depositValue(d, end) - depositValue(d, start);
  return simpleInterest(d.principal, d.rateBps, daysBetween(start, end));
}
