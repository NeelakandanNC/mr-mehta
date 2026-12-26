import { describe, expect, it } from "vitest";
import { commissionCost } from "@/lib/money/commission";

describe("commission cost", () => {
  it("works out one year by hand", () => {
    // 1,00,000 grows to 1,10,000. The seller takes 0.82% of that: 902.
    expect(commissionCost(10_000_000n, 1, 1000, 82)).toEqual({
      without: 11_000_000n, after: 10_909_800n, lost: 90_200n, paid: 90_200n,
    });
  });
  it("costs more than the seller is paid, because the commission stops growing", () => {
    const { without, after, lost, paid } = commissionCost(100_000_000n, 15, 1000, 82);
    expect(without).toBe(417_724_817n); // 10,00,000 x 1.1^15
    expect(lost).toBe(without - after);
    expect(lost).toBeGreaterThan(paid);
  });
  it("costs nothing without a commission", () => {
    expect(commissionCost(10_000_000n, 20, 1000, 0)).toMatchObject({ lost: 0n, paid: 0n });
  });
});
