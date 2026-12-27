import { addMonths } from "@/lib/date";

export type Loan = { id: string; balance: bigint; /** Yearly, in hundredths of a percent. */ rateBps: number; monthly: bigint };
export const ORDERS = ["highest_rate", "smallest_balance"] as const;
export type Order = (typeof ORDERS)[number];
export type Payoff = { months: number; interest: bigint; /** Month each loan ends, by id. */ endsIn: Record<string, number> };

/** Fifty years. A plan longer than this is not a plan. */
const MAX_MONTHS = 600;
const monthInterest = (l: Loan) => (l.balance * BigInt(l.rateBps) + 60_000n) / 120_000n;

/** Paying only the usual amount on each loan. Null when one of them would never end. */
export function payUsual(loans: Loan[]): Payoff | null {
  return run(loans, 0n, "highest_rate", false);
}

/**
 * Paying the same total every month, plus `extra`, until everything is cleared. When a
 * loan ends, its payment moves on to the next one in the chosen order.
 */
export function payTogether(loans: Loan[], extra: bigint, order: Order): Payoff | null {
  return run(loans, extra, order, true);
}

function run(input: Loan[], extra: bigint, order: Order, moveOn: boolean): Payoff | null {
  const loans = input.filter((l) => l.balance > 0n).map((l) => ({ ...l }));
  const endsIn: Record<string, number> = {};
  let interest = 0n;
  let months = 0;
  while (loans.some((l) => l.balance > 0n)) {
    if (++months > MAX_MONTHS) return null;
    let spare = extra;
    for (const loan of loans) {
      const charge = monthInterest(loan);
      loan.balance += charge;
      interest += charge;
      const paid = loan.balance < loan.monthly ? loan.balance : loan.monthly;
      loan.balance -= paid;
      spare += loan.monthly - paid;
    }
    if (moveOn) {
      const open = loans.filter((l) => l.balance > 0n).sort((a, b) => {
        const byBalance = a.balance < b.balance ? -1 : a.balance > b.balance ? 1 : 0;
        return order === "highest_rate" ? b.rateBps - a.rateBps || byBalance : byBalance || b.rateBps - a.rateBps;
      });
      for (const loan of open) {
        const paid = loan.balance < spare ? loan.balance : spare;
        loan.balance -= paid;
        spare -= paid;
      }
    }
    for (const loan of loans) if (loan.balance === 0n) endsIn[loan.id] ??= months;
  }
  return { months, interest, endsIn };
}

/** Whole months from one date to a later one, and at least one. */
export function monthsUntil(from: string, to: string): number {
  let months = 0;
  while (addMonths(from, months + 1) <= to) months++;
  return Math.max(1, months);
}

/** What to put aside each month, in whole rupees rounded up, counting no interest. */
export function goalMonthly(target: bigint, saved: bigint, months: number): bigint {
  const left = target - saved;
  if (left <= 0n) return 0n;
  const perMonth = 100n * BigInt(months);
  return ((left + perMonth - 1n) / perMonth) * 100n;
}
