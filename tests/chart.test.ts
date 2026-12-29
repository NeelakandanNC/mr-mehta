import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import type { Card, ChartView } from "@/lib/cards";
import { change, chartRange, getChart, rangeBefore } from "@/server/chart";
import { runTool } from "@/server/agent/tools";
import { addTransactions, undo, type NewEntry } from "@/server/transactions";

const TODAY = "2026-12-25";
let user: string;
const add = (entries: NewEntry[], userId = user) =>
  addTransactions({ userId, batchId: randomUUID(), entryMethod: "text", entries, today: TODAY });
const spend = (amount: string, date: string, more: Partial<NewEntry> = {}): NewEntry => ({ kind: "expense", category: "food", amount, date, ...more });
const amounts = (chart: ChartView | null, panel = 0) => chart!.panels[panel].points.map((p) => p.marks.map((m) => m.amount).join(" / "));
const fact = (chart: ChartView | null, label: string) => chart!.facts.find((f) => f.label === label)?.value;

beforeEach(async () => {
  user = await createUser();
});
afterAll(deleteUsers);

describe("trends", () => {
  it("shows food by month, averages whole months only and marks the current one", async () => {
    await add([
      spend("100", "2026-07-01"), spend("300", "2026-08-10"), spend("200", "2026-10-05"), spend("150.50", "2026-10-31"),
      spend("500", "2026-11-30"), spend("60", "2026-12-02"), spend("9000", "2026-11-01", { category: "rent" }),
    ]);
    const chart = await getChart(user, { show: "spending", by: "month", categories: ["food"], last_months: 6 }, TODAY);
    expect(chart!.form).toBe("columns");
    expect(chart!.title).toBe("Spending on food, month by month");
    expect(chart!.panels[0].points.map((p) => p.label)).toEqual(["Jul", "Aug", "Sept", "Oct", "Nov", "Dec"]);
    expect(amounts(chart)).toEqual(["₹100", "₹300", "₹0", "₹350.50", "₹500", "₹60"]);
    expect(chart!.panels[0].points.map((p) => p.partial)).toEqual([false, false, false, false, false, true]);
    expect(chart!.headline).toEqual({ label: "Average a month", amount: "₹250" }); // 1,250.50 over 5 months
    expect(fact(chart, "Highest")).toBe("November 2026, ₹500");
    expect(fact(chart, "November 2026 against the one before")).toBe("₹149.50 more (43%)");
    expect(fact(chart, "This month so far")).toBe("₹60");
    expect(chart!.panels[0].points[4].marks[0].size).toBe(100);
    expect(chart!.panels[0].average!.size).toBe(50);
  });

  it("starts where the book starts, so empty months don't pull the average down", async () => {
    await add([spend("400", "2026-10-02"), spend("600", "2026-11-02")]);
    const chart = await getChart(user, { show: "spending", by: "month", last_months: 12 }, TODAY);
    expect(chart!.panels[0].points.map((p) => p.label)).toEqual(["Oct", "Nov", "Dec"]);
    expect(chart!.headline.amount).toBe("₹500");
    expect(chart!.notes).toEqual(["Your book starts on 2 October 2026."]);
  });

  it("does not count a month the book joined late as a whole one", async () => {
    await add([spend("50", "2026-10-28"), spend("600", "2026-11-02")]);
    const chart = await getChart(user, { show: "spending", by: "month" }, TODAY);
    expect(chart!.panels[0].points.map((p) => p.partial)).toEqual([true, false, true]);
    expect(chart!.panels[0].average).toBeNull();
    expect(chart!.headline).toEqual({ label: "In all", amount: "₹650" });
  });

  it("gives several categories a chart each on one scale", async () => {
    await add([spend("100", "2026-11-02"), spend("400", "2026-11-03", { category: "fuel" })]);
    const chart = await getChart(user, { show: "spending", by: "month", categories: ["food", "fuel"], last_months: 2 }, TODAY);
    expect(chart!.panels.map((p) => [p.label, p.total, p.points[0].marks[0].size])).toEqual([["Food", "₹100", 25], ["Fuel", "₹400", 100]]);
  });

  it("sets income beside spending and leaves transfers out", async () => {
    await add([
      { kind: "income", amount: "1000", date: "2026-11-01", category: "salary" }, spend("1200.25", "2026-11-05"),
      { kind: "transfer", amount: "5000", date: "2026-11-06", source: { method: "debit_card" }, to: { method: "cash" } },
    ]);
    const chart = await getChart(user, { show: "both", by: "month", last_months: 2 }, TODAY);
    expect(amounts(chart)[0]).toBe("₹1,000 / ₹1,200.25");
    expect(chart!.headline).toEqual({ label: "Spent more than came in, by", amount: "₹200.25" });
    expect(chart!.legend.map((l) => l.label)).toEqual(["Came in", "Went out"]);
    expect(fact(chart, "November 2026")).toBe("₹200.25 short");
    expect(fact(chart, "December 2026 so far")).toBe("₹0 left");
  });

  it("never sets income beside something that is only spent on", async () => {
    await add([spend("100", "2026-12-02"), { kind: "income", amount: "1000", date: "2026-12-01", category: "salary" }]);
    const food = await getChart(user, { show: "both", by: "month", categories: ["food"], last_months: 1 }, TODAY);
    expect([food!.title, food!.headline.amount]).toEqual(["Spending on food, month by month", "₹100"]);
    expect((await getChart(user, { show: "both", by: "category" }, TODAY))!.title).toBe("Spending, by category");
  });

  it("puts weeks and weekdays in the right place", async () => {
    await add([spend("70", "2026-12-06"), spend("30", "2026-12-07"), spend("20", "2026-12-13")]); // Sun, Mon, Sun
    const weeks = await getChart(user, { show: "spending", by: "week", period: "this_month" }, TODAY);
    expect(weeks!.panels[0].points.map((p) => p.full)).toEqual(["Week of 30 November", "Week of 7 December", "Week of 14 December", "Week of 21 December"]);
    expect(amounts(weeks)).toEqual(["₹70", "₹50", "₹0", "₹0"]);
    const days = await getChart(user, { show: "spending", by: "weekday" }, TODAY);
    expect(days!.headline).toEqual({ label: "Sundays", amount: "₹90" });
    expect(fact(days, "Share of the total")).toBe("75.0%");
  });
});

describe("comparisons and rankings", () => {
  it("sets part of a month against the same days of the last one", async () => {
    await add([
      spend("300", "2026-12-03"), spend("200", "2026-12-04", { category: "fuel" }),
      spend("100", "2026-11-25"), spend("50", "2026-11-10", { category: "health" }), spend("999", "2026-11-28"),
    ]);
    const chart = await getChart(user, { show: "spending", by: "category", period: "this_month", compare: true }, TODAY);
    expect(chart!.periodLabel).toBe("1 Dec to 25 Dec against 1 Nov to 25 Nov");
    expect(chart!.panels[0].points.map((p) => [p.label, ...p.marks.map((m) => m.amount), p.note])).toEqual([
      ["Food", "₹300", "₹100", "₹200 more (200%)"], ["Fuel", "₹200", "₹0", "₹200 more"], ["Health", "₹0", "₹50", "₹50 less (100%)"],
    ]);
    expect(fact(chart, "Change")).toBe("₹350 more (233%)");
  });

  it("ranks places whatever their capitals, folds the tail and splits by way of paying", async () => {
    await add([
      spend("100", "2026-12-01", { merchant: "Demo Cafe" }), spend("50", "2026-12-02", { merchant: "demo cafe" }),
      ...Array.from({ length: 9 }, (_, i) => spend(String(i + 1), "2026-12-03", { merchant: `Stall ${i}` })),
      spend("500", "2026-12-04", { merchant: "Big Shop", splits: [{ method: "cash", amount: "200" }, { method: "upi", amount: "300" }] }),
    ]);
    const places = await getChart(user, { show: "spending", by: "place" }, TODAY);
    const points = places!.panels[0].points;
    expect(points.slice(0, 2).map((p) => [p.label, p.marks[0].amount])).toEqual([["Big Shop", "₹500"], ["Demo Cafe", "₹150"]]);
    expect(points).toHaveLength(8);
    expect(points[7].label).toBe("4 others");
    expect(places!.headline.amount).toBe("₹695");
    const ways = await getChart(user, { show: "spending", by: "payment_method", categories: ["food"] }, TODAY);
    expect(ways!.headline.amount).toBe("₹695");
    expect(ways!.panels[0].points.map((p) => p.label)).toContain("UPI");
  });

  it("works out fair periods to compare with", () => {
    expect(rangeBefore({ from: "2026-11-01", to: "2026-11-30" })).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(rangeBefore({ from: "2026-03-01", to: "2026-03-30" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(rangeBefore({ from: "2026-10-01", to: "2026-12-25" })).toEqual({ from: "2026-07-01", to: "2026-09-25" });
    expect(rangeBefore({ from: "2026-12-19", to: "2026-12-25" })).toEqual({ from: "2026-12-12", to: "2026-12-18" });
    expect(chartRange({ show: "spending", by: "month", last_months: 3 }, "2027-01-31")).toMatchObject({ from: "2026-11-01", to: "2027-01-31" });
    expect(change(1n, 100000n)).toBe("₹999.99 less (100%)");
  });
});

describe("the tool", () => {
  const cards: Card[] = [];
  const run = async (args: object, userId = user) =>
    JSON.parse(await runTool("draw_chart", JSON.stringify(args), { userId, batchId: randomUUID(), entryMethod: "text", today: TODAY, saved: new Set(), onCard: (c) => cards.push(c) }));

  it("draws only from this user's live entries, and draws nothing when there are none", async () => {
    const other = await createUser();
    await add([spend("700", "2026-12-02")], other);
    const [gone] = await add([spend("500", "2026-12-02")]);
    await undo(user, { id: gone.id });
    cards.length = 0;
    expect((await run({ show: "spending", by: "month" })).status).toMatch(/nothing recorded/);
    expect(cards).toEqual([]);
    await add([spend("80", "2026-12-02")]);
    expect((await run({ show: "spending", by: "month" })).chart).toBe("Spending, month by month");
    expect(cards).toHaveLength(1);
  });

  it("explains input it can't use", async () => {
    expect((await run({ show: "both", by: "category", compare: true })).error).toMatch(/one at a time/);
    expect((await run({ show: "spending", by: "day", from: "2026-01-01" })).error).toMatch(/31 days/);
    expect((await run({ show: "spending", by: "month", from: "2026-02-30" })).error).toMatch(/real dates/);
  });
});
