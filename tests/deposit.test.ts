import { describe, expect, it } from "vitest";
import { addMonths, daysBetween } from "@/lib/date";
import { depositValue, interestBetween, type Deposit } from "@/lib/money/deposit";
import { costOf, formatE4, parseE4, parseRateBps, priceFrom, unitsFrom } from "@/lib/money/units";

const fd = (over: Partial<Deposit> = {}): Deposit => ({
  principal: 10000000n, rateBps: 700, startOn: "2026-01-15", maturesOn: "2027-01-15",
  payout: "at_maturity", compounding: "quarterly", ...over,
});

describe("deposits", () => {
  it.each([
    ["quarterly", 10718590n], // 1,00,000 x 1.0175^4 = 1,07,185.90
    ["yearly", 10700000n],
    ["monthly", 10722901n], // x (1 + 0.07/12)^12 = 1,07,229.01
    ["half_yearly", 10712250n],
  ] as const)("compounds %s", (compounding, want) => {
    expect(depositValue(fd({ compounding }), "2027-01-15")).toBe(want);
  });
  it("stops growing at maturity and starts at the principal", () => {
    expect(depositValue(fd(), "2030-01-01")).toBe(10718590n);
    expect(depositValue(fd(), "2026-01-15")).toBe(10000000n);
  });
  it("splits interest between tax years without losing any", () => {
    const first = interestBetween(fd(), "2025-04-01", "2026-03-31");
    const second = interestBetween(fd(), "2026-04-01", "2027-03-31");
    expect(first + second).toBe(718590n);
  });
  it("pays simple interest when it is paid out", () => {
    const paid = fd({ payout: "monthly" });
    expect(depositValue(paid, "2026-08-01")).toBe(10000000n);
    expect(interestBetween(paid, "2026-01-01", "2027-12-31")).toBe(700000n);
  });
});

describe("dates", () => {
  it("keeps month ends", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-25", -5)).toBe("2026-07-25");
    expect(addMonths("2027-11-30", 3)).toBe("2028-02-29");
    expect(daysBetween("2026-12-25", "2027-01-01")).toBe(7);
  });
});

describe("units", () => {
  it("keeps four decimals", () => {
    expect(parseE4("1,234.5678")).toBe(12345678n);
    expect(formatE4(12500n)).toBe("1.25");
    expect(formatE4(100000n)).toBe("10");
    expect(parseE4("ten")).toBeNull();
    expect(parseE4("-5")).toBeNull();
  });
  it("multiplies and divides to the paisa", () => {
    expect(costOf(parseE4("102.345")!, parseE4("48.8547")!)).toBe(500003n);
    expect(priceFrom(100000n, parseE4("4")!)).toBe(parseE4("250"));
    expect(unitsFrom(500000n, parseE4("50")!)).toBe(parseE4("100"));
  });
  it("reads rates", () => {
    expect(parseRateBps("7.25%")).toBe(725);
    expect(parseRateBps("7")).toBe(700);
    expect(parseRateBps("70")).toBeNull();
  });
});
