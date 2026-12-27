import { describe, expect, it } from "vitest";
import { goalMonthly, monthsUntil, payTogether, payUsual, type Loan } from "@/lib/money/plan";

const loan = (id: string, rupees: number, rateBps: number, monthly: number): Loan => ({
  id, balance: BigInt(rupees) * 100n, rateBps, monthly: BigInt(monthly) * 100n,
});

describe("paying off loans", () => {
  it("matches a schedule worked out by hand", () => {
    // 10,000 at 12% is 1% a month. 100 + 51 + 1.51 interest over three payments.
    expect(payUsual([loan("a", 10_000, 1200, 5_000)])).toEqual({ months: 3, interest: 15_251n, endsIn: { a: 3 } });
  });
  it("divides evenly when there is no interest", () => {
    expect(payUsual([loan("a", 12_000, 0, 1_000)])).toMatchObject({ months: 12, interest: 0n });
  });
  it("agrees with the bank formula on a long loan", () => {
    // 5,00,000 at 9% over 60 months has an EMI of 10,379.18.
    const result = payUsual([{ id: "a", balance: 50_000_000n, rateBps: 900, monthly: 1_037_918n }])!;
    expect(result.months).toBeLessThanOrEqual(61);
    expect(Number(result.interest) / 100).toBeCloseTo(122_751, -1);
  });
  it("says so when the payment does not cover the interest", () => {
    expect(payUsual([loan("card", 1_00_000, 4200, 3_000)])).toBeNull();
    expect(payTogether([loan("card", 1_00_000, 4200, 3_000)], 5_000_00n, "highest_rate")).not.toBeNull();
  });
  it("moves a finished loan's payment to the next one", () => {
    const loans = [loan("small", 5_000, 1000, 2_500), loan("big", 60_000, 1000, 2_500)];
    const alone = payUsual(loans)!;
    const together = payTogether(loans, 0n, "highest_rate")!;
    expect(together.months).toBeLessThan(alone.months);
    expect(together.interest).toBeLessThan(alone.interest);
  });
  it("costs least when the dearest loan goes first, and clears one soonest the other way", () => {
    const loans = [loan("dear", 80_000, 3600, 3_500), loan("small", 20_000, 900, 1_000)];
    const rate = payTogether(loans, 5_000_00n, "highest_rate")!;
    const small = payTogether(loans, 5_000_00n, "smallest_balance")!;
    expect(rate.interest).toBeLessThan(small.interest);
    expect(Math.min(...Object.values(small.endsIn))).toBeLessThan(Math.min(...Object.values(rate.endsIn)));
  });
  it("passes leftover money on within the same month", () => {
    expect(payTogether([loan("a", 100, 0, 100), loan("b", 900, 0, 100)], 800_00n, "highest_rate")!.months).toBe(1);
  });
  it("has nothing to do without loans", () => {
    expect(payTogether([], 100n, "highest_rate")).toEqual({ months: 0, interest: 0n, endsIn: {} });
    expect(payUsual([loan("done", 0, 900, 100)])!.months).toBe(0);
  });
  it("does not change the loans it is given", () => {
    const loans = [loan("a", 1_000, 900, 100)];
    payUsual(loans);
    expect(loans[0].balance).toBe(100_000n);
  });
});

describe("saving for a goal", () => {
  it("counts whole months, and never fewer than one", () => {
    expect(monthsUntil("2026-12-27", "2027-12-27")).toBe(12);
    expect(monthsUntil("2026-12-27", "2027-12-26")).toBe(11);
    expect(monthsUntil("2026-12-27", "2027-01-02")).toBe(1);
    expect(monthsUntil("2026-01-31", "2026-02-28")).toBe(1);
  });
  it("rounds up to the rupee so the goal is always met", () => {
    expect(goalMonthly(100_000_00n, 0n, 12)).toBe(8_334_00n);
    expect(goalMonthly(120_000_00n, 0n, 12)).toBe(10_000_00n);
    expect(goalMonthly(100_01n, 0n, 1)).toBe(101_00n);
    expect(goalMonthly(500n, 500n, 3)).toBe(0n);
    expect(goalMonthly(500n, 900n, 3)).toBe(0n);
  });
});
