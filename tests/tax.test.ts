import { describe, expect, it } from "vitest";
import { compareRegimes, computeTax, NO_INCOME, type TaxInput } from "@/tax/engine";

const rs = (n: number) => BigInt(Math.round(n * 100));
const input = (over: Partial<TaxInput>): TaxInput => ({ ...NO_INCOME, ...over });
const tax = (regime: "new" | "old", over: Partial<TaxInput>) => computeTax(input(over), regime).total;

describe("figures the brief requires", () => {
  it.each([
    ["new, taxable 12 lakh", "new", { other: rs(1200000) }, 0],
    ["new, salary 12.75 lakh", "new", { salary: rs(1275000) }, 0],
    ["new, taxable 12.1 lakh with marginal relief", "new", { other: rs(1210000) }, 10400],
    ["new, salary 20 lakh", "new", { salary: rs(2000000) }, 192400],
    ["old, taxable 10 lakh", "old", { other: rs(1000000) }, 117000],
  ] as const)("%s", (_name, regime, over, want) => {
    expect(tax(regime, over)).toBe(rs(want));
  });

  it("taxes a 2 lakh long-term equity gain at 9,750", () => {
    const other = rs(2000000);
    expect(tax("new", { other, equityLong: rs(200000) }) - tax("new", { other })).toBe(rs(9750));
  });
});

describe("slabs", () => {
  it.each([
    [0, 0],
    [400000, 0],
    // Hand-worked: 20,000 + 40,000 + 60,000 + 80,000 + 1,00,000 + 30% of 1 lakh = 3,30,000, plus 4%.
    [2500000, 343200],
    [1600000, 124800],
  ])("new regime on %i", (income, want) => {
    expect(tax("new", { other: rs(income) })).toBe(rs(want));
  });

  it("gives older people a higher old-regime exemption", () => {
    const other = rs(1000000);
    expect(tax("old", { other, age: "60_to_79" })).toBe(rs(114400));
    expect(tax("old", { other, age: "80_plus" })).toBe(rs(104000));
  });

  it("gives the old-regime rebate up to 5 lakh and not a rupee above", () => {
    expect(tax("old", { other: rs(500000) })).toBe(0n);
    expect(tax("old", { other: rs(500100) })).toBe(rs(13021)); // (12,500 + 20) x 1.04, to the rupee
  });

  it("never charges more tax than the income above 12 lakh", () => {
    for (let extra = 1000; extra <= 70000; extra += 3000) {
      const result = computeTax(input({ other: rs(1200000 + extra) }), "new");
      expect(result.incomeTax - result.rebate).toBeLessThanOrEqual(rs(extra));
    }
  });
});

describe("capital gains", () => {
  it("does not let the new-regime rebate cover special-rate gains", () => {
    // 1 lakh short-term at 20% = 20,000, plus cess. The slab part is fully rebated.
    expect(tax("new", { other: rs(800000), equityShort: rs(100000) })).toBe(rs(20800));
  });

  it("counts gains when deciding if income is within 12 lakh", () => {
    const over = computeTax(input({ other: rs(1150000), equityLong: rs(200000) }), "new");
    // Total 13.5 lakh. Slab tax 55,000 is far below the 1.5 lakh excess, so no relief.
    expect(over.rebate).toBe(0n);
    expect(over.total).toBe(rs(66950)); // (55,000 + 9,375) x 1.04
  });

  it("uses up an unused exemption limit against gains", () => {
    // 1 lakh other income leaves 3 lakh of the 4 lakh limit.
    expect(tax("new", { other: rs(100000), equityShort: rs(350000) })).toBe(rs(10400));
    expect(tax("new", { other: rs(100000), equityLong: rs(425000) })).toBe(0n);
  });

  it("sets short-term losses against any gain and long-term losses only against long-term", () => {
    const other = rs(2000000);
    const base = tax("new", { other });
    expect(tax("new", { other, equityShort: rs(-100000), equityLong: rs(325000) }) - base).toBe(rs(13000));
    expect(tax("new", { other, equityShort: rs(100000), equityLong: rs(-300000) }) - base).toBe(rs(20800));
    expect(computeTax(input({ other, equityLong: rs(-300000) }), "new").unusedLongLoss).toBe(rs(300000));
  });

  it("taxes debt fund gains at slab rates", () => {
    expect(tax("new", { other: rs(2400000), slabGains: rs(100000) })).toBe(tax("new", { other: rs(2500000) }));
  });

  it("does not let deductions reduce special-rate gains", () => {
    const result = computeTax(input({ equityShort: rs(1000000), section123: rs(150000) }), "old");
    expect(result.deductions).toBe(0n);
    expect(result.total).toBe(rs(156000)); // 20% of 7.5 lakh, plus cess
  });
});

describe("old-regime deductions", () => {
  it("applies each cap", () => {
    const result = computeTax(
      input({
        salary: rs(1500000),
        section123: rs(200000),
        nps: rs(80000),
        healthSelf: rs(40000),
        healthParents: rs(60000),
        parentsSenior: true,
        homeLoanInterest: rs(300000),
      }),
      "old",
    );
    // 1,50,000 + 50,000 + 25,000 + 50,000
    expect(result.deductions).toBe(rs(275000));
    // 15,00,000 - 50,000 - 2,00,000 home loan - 2,75,000
    expect(result.taxableIncome).toBe(rs(975000));
  });

  it("lets a home loan loss reduce gains when other income runs out", () => {
    const result = computeTax(input({ homeLoanInterest: rs(200000), equityShort: rs(1000000) }), "old");
    expect(result.taxableIncome).toBe(rs(800000));
  });

  it("ignores them in the new regime", () => {
    const salary = rs(2000000);
    expect(tax("new", { salary, section123: rs(150000), nps: rs(50000), homeLoanInterest: rs(200000), hraExempt: rs(200000) })).toBe(
      tax("new", { salary }),
    );
  });

  it("takes 30% off rent in both regimes", () => {
    expect(computeTax(input({ rent: rs(1000000) }), "new").taxableIncome).toBe(rs(700000));
    expect(computeTax(input({ rent: rs(1000000) }), "old").taxableIncome).toBe(rs(700000));
  });

  it("limits the standard deduction to the salary", () => {
    expect(computeTax(input({ salary: rs(30000) }), "new").taxableIncome).toBe(0n);
  });
});

describe("surcharge", () => {
  it("starts above 50 lakh, softened by marginal relief", () => {
    const at = computeTax(input({ other: rs(5000000) }), "new");
    expect(at.surcharge).toBe(0n);
    expect(at.incomeTax).toBe(rs(1080000));
    const above = computeTax(input({ other: rs(5010000) }), "new");
    // Tax 10,83,000. It may exceed 10,80,000 by only the extra 10,000.
    expect(above.surcharge).toBe(rs(7000));
    const far = computeTax(input({ other: rs(8000000) }), "new");
    expect(far.surcharge).toBe(rs(198000));
  });

  it("keeps the 10% surcharge in the relief just above 1 crore", () => {
    const at = computeTax(input({ other: rs(10000000) }), "new");
    const above = computeTax(input({ other: rs(10010000) }), "new");
    expect(above.incomeTax + above.surcharge - (at.incomeTax + at.surcharge)).toBe(rs(10000));
  });

  it("refuses incomes above 2 crore instead of guessing", () => {
    expect(() => computeTax(input({ other: rs(20000100) }), "new")).toThrow(/2 crore/);
  });
});

describe("comparison", () => {
  it("picks the cheaper regime and the difference", () => {
    const result = compareRegimes(input({ salary: rs(1500000) }));
    expect(result.better).toBe("new");
    expect(result.difference).toBe(result.old.total - result.new.total);
  });
  it("says when they match", () => {
    expect(compareRegimes(NO_INCOME).better).toBe("same");
  });
  it("subtracts tax already deducted", () => {
    const result = computeTax(input({ salary: rs(2000000), tds: rs(150000) }), "new");
    expect(result.balance).toBe(rs(42400));
  });
});
