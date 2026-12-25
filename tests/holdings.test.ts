import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import { addHoldings, getPortfolio, removeLots, updatePrice, type NewHolding } from "@/server/holdings";
import { getOverview } from "@/server/overview";
import { monthlyTotals, querySpending } from "@/server/spending";
import { getTax, saveTaxDetails } from "@/server/tax";
import { addTransactions, InputError } from "@/server/transactions";

const TODAY = "2026-12-25";
let user: string;
const add = (...items: NewHolding[]) =>
  addHoldings({ userId: user, batchId: randomUUID(), entryMethod: "voice", items, today: TODAY });
const earn = (amount: string, category: string, date: string) =>
  addTransactions({
    userId: user, batchId: randomUUID(), entryMethod: "text", today: TODAY,
    entries: [{ kind: "income", amount, category, date, source: { method: "upi" } }],
  });

beforeEach(async () => {
  user = await createUser();
});
afterAll(deleteUsers);

describe("fixed deposits", () => {
  it("works out maturity from the tenure", async () => {
    const [fd] = await add({ type: "fd", name: "Demo Bank", amount: "1 lakh", rate: "7", date: "2026-01-15", tenure: { value: 1, unit: "years" } });
    expect(fd.maturity).toMatchObject({ on: "15 Jan 2027", daysLeft: 21, amount: "₹1,07,185.90" });
    expect(fd.assumptions).toEqual(["Interest stays in and compounds quarterly"]);
  });
  it.each([
    [{ amount: "1 lakh", rate: "7" }, /maturity date or how long/],
    [{ amount: "1 lakh", tenure: { value: 1, unit: "years" as const } }, /interest rate/],
    [{ rate: "7", tenure: { value: 1, unit: "years" as const } }, /amount deposited/],
    [{ amount: "1 lakh", rate: "7", matures_on: "2020-01-01" }, /after the start/],
  ])("asks for what is missing: %o", async (part, message) => {
    await expect(add({ type: "fd", name: "Demo Bank", ...part })).rejects.toThrow(message);
    expect((await getPortfolio(user, TODAY)).holdings).toEqual([]);
  });
  it("keeps two deposits at one bank apart", async () => {
    const fd: NewHolding = { type: "fd", name: "Demo Bank", amount: "50000", rate: "7", tenure: { value: 1, unit: "years" } };
    await add(fd, fd);
    expect((await getPortfolio(user, TODAY)).holdings).toHaveLength(2);
  });
});

describe("shares and funds", () => {
  it("adds a second purchase as its own lot", async () => {
    await add({ type: "equity", name: "Demo Steel", units: "10", price: "1500", platform: "Demo Broker", date: "2025-06-01" });
    await add({ type: "equity", name: "demo steel", units: "5", price: "1600", date: "2026-11-01" });
    const { holdings, invested, someAtCost } = await getPortfolio(user, TODAY);
    expect(holdings).toHaveLength(1);
    expect(holdings[0].lots.map((l) => [l.units, l.cost, l.term])).toEqual([
      ["10", "₹15,000", "Long term"],
      ["5", "₹8,000", "Short term"],
    ]);
    expect(invested).toBe("₹23,000");
    expect(someAtCost).toBe(true);
    expect(holdings[0].gain).toBeNull();
  });
  it("needs more than 12 months for long term", async () => {
    await add({ type: "equity", name: "Edge", units: "1", price: "10", date: "2025-12-25" });
    expect((await getPortfolio(user, TODAY)).holdings[0].lots[0].term).toBe("Short term");
    expect((await getPortfolio(user, "2026-12-26")).holdings[0].lots[0].term).toBe("Long term");
  });
  it("values a holding from a price or a total", async () => {
    const [h] = await add({ type: "mutual_fund", name: "Demo Index Fund", amount: "10000", price: "50", fund_type: "equity" });
    expect(h.detail).toBe("Equity fund, 200 units");
    expect(await updatePrice(user, h.id, { price: "55.5" }, TODAY)).toMatchObject({ value: "₹11,100", gain: "+₹1,100", gainPercent: "11.0%" });
    expect(await updatePrice(user, h.id, { total_value: "9000" }, TODAY)).toMatchObject({ value: "₹9,000", gain: "-₹1,000", loss: true });
  });
  it("saves nothing when one item is incomplete", async () => {
    await expect(
      add({ type: "equity", name: "A", units: "1", price: "10" }, { type: "equity", name: "B", amount: "500" }),
    ).rejects.toThrow(InputError);
    expect((await getPortfolio(user, TODAY)).holdings).toEqual([]);
  });
  it("never counts buying as spending, and can be removed", async () => {
    const [h] = await add({ type: "bond", name: "Demo Bond", units: "10", price: "980", rate: "8", matures_on: "2030-01-01" });
    expect((await querySpending(user, {}, TODAY)).count).toBe(0);
    expect(await removeLots(user, { holdingId: h.id })).toBe(1);
    expect((await getPortfolio(user, TODAY)).value).toBe("₹0");
  });
});

describe("tax from the user's data", () => {
  it("returns nothing without income", async () => {
    expect(await getTax(user, TODAY)).toBeNull();
  });
  it("fills unrecorded months with the usual salary and says so", async () => {
    await earn("85000", "salary", "2026-11-01");
    await earn("85000", "salary", "2026-12-01");
    const tax = (await getTax(user, TODAY))!;
    expect(tax.income).toEqual([{ label: "Salary", amount: "₹10,20,000" }]);
    expect(tax.new.total).toBe("₹0");
    expect(tax.better).toBe("new");
    expect(tax.assumptions).toContain("Salary is ₹85,000 in the 10 months not recorded, before any TDS");
    expect(tax.sources.some((s) => !s.verified)).toBe(true);
  });
  it("does not repeat a bonus", async () => {
    await earn("85000", "salary", "2026-11-01");
    await earn("285000", "salary", "2026-12-01");
    expect((await getTax(user, TODAY))!.income[0].amount).toBe("₹12,20,000");
  });
  it("uses stated details over guesses", async () => {
    await earn("85000", "salary", "2026-12-01");
    await saveTaxDetails(user, { details: { annual_salary: "20 lakh", tds_paid: "1.5 lakh" } });
    const tax = (await getTax(user, TODAY))!;
    expect(tax.new.total).toBe("₹1,92,400");
    expect(tax.new.lines.at(-1)).toEqual({ label: "Still to pay", amount: "₹42,400" });
  });
  it("adds this year's FD interest and warns about TDS", async () => {
    await saveTaxDetails(user, { details: { annual_salary: "20 lakh" } });
    await add({ type: "fd", name: "Demo Bank", amount: "10 lakh", rate: "7", date: "2026-04-01", tenure: { value: 2, unit: "years" }, payout: "yearly" });
    const tax = (await getTax(user, TODAY))!;
    expect(tax.income).toContainEqual({ label: "Interest", amount: "₹70,000" });
    expect(tax.notes[0]).toMatch(/Demo Bank is likely to deduct TDS/);
  });
  it("leaves out last tax year's income", async () => {
    await earn("50000", "freelance", "2026-03-31");
    expect(await getTax(user, TODAY)).toBeNull();
  });
});

describe("the fixed pages", () => {
  it("compares with the same days last month and lists six months", async () => {
    for (const [amount, date] of [["500", "2026-12-10"], ["300", "2026-11-20"], ["900", "2026-11-28"]]) {
      await addTransactions({
        userId: user, batchId: randomUUID(), entryMethod: "text", today: TODAY,
        entries: [{ kind: "expense", amount, category: "food", date, source: { method: "cash" } }],
      });
    }
    const { expense } = await getOverview(user, TODAY);
    expect(expense.change).toBe("₹200 more than by this day last month");
    const months = await monthlyTotals(user, "expense", TODAY);
    expect(months.map((m) => m.month)).toEqual(["Jul", "Aug", "Sept", "Oct", "Nov", "Dec"]);
    expect(months.map((m) => m.amount)).toEqual(["₹0", "₹0", "₹0", "₹0", "₹1,200", "₹500"]);
  });
});
