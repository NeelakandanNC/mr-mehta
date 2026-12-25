import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import { formatShort } from "@/lib/money/format";
import { monthFlow, spendingCalendar } from "@/server/spending";
import { addTransactions, expensesOn, undo, type NewEntry } from "@/server/transactions";

const TODAY = "2026-12-25";
let user: string;
const add = (entries: NewEntry[], userId = user) =>
  addTransactions({ userId, batchId: randomUUID(), entryMethod: "text", entries, today: TODAY });
const spend = (amount: string, date: string): NewEntry => ({ kind: "expense", amount, date });

beforeEach(async () => {
  user = await createUser();
});
afterAll(deleteUsers);

describe("spending calendar", () => {
  it("lays out the whole month from the right weekday", async () => {
    const c = await spendingCalendar(user, TODAY);
    expect([c.month, c.offset, c.days.length]).toEqual(["December 2026", 2, 31]); // 1 Dec 2026 is a Tuesday
    expect(c.days.every((d) => d.level === 0 && d.amount === null)).toBe(true);
    expect([c.days[23].when, c.days[24].when, c.days[25].when]).toEqual(["past", "today", "future"]);
    expect((await spendingCalendar(user, "2028-02-10")).days).toHaveLength(29);
  });

  it("adds a day's expenses and ranks days, so rent doesn't hide the rest", async () => {
    await add([
      spend("22000", "2026-12-01"), spend("100", "2026-12-02"), spend("150.50", "2026-12-02"),
      spend("300", "2026-12-03"), spend("400", "2026-12-04"),
      spend("999", "2026-11-30"), { kind: "income", amount: "50000", date: "2026-12-05" },
    ]);
    const { days } = await spendingCalendar(user, TODAY);
    expect(days.slice(0, 5).map((d) => [d.amount, d.short, d.level])).toEqual([
      ["₹22,000", "22,000", 4], ["₹250.50", "251", 1], ["₹300", "300", 2], ["₹400", "400", 3], [null, null, 0],
    ]);
  });

  it("shows only this user's live entries for a day", async () => {
    const [kept, removed] = [await add([spend("100", "2026-12-02")]), await add([spend("500", "2026-12-02")])];
    await undo(user, { id: removed[0].id });
    const other = await createUser();
    await add([spend("700", "2026-12-02")], other);
    expect((await expensesOn(user, "2026-12-02")).map((e) => e.id)).toEqual(kept.map((e) => e.id));
    expect((await spendingCalendar(user, TODAY)).days[1].amount).toBe("₹100");
  });
});

it("compares spending with income", () => {
  expect(monthFlow(0n, 500_00n)).toBeNull();
  expect(monthFlow(97_000_00n, 38_758_00n)).toEqual({ received: "₹97,000", gap: "₹58,242", over: false, spentWidth: 39.9 });
  expect(monthFlow(1_000_00n, 1_500_00n)).toEqual({ received: "₹1,000", gap: "₹500", over: true, spentWidth: 100 });
});

it("shortens amounts for small squares", () => {
  expect([0n, 49n, 50n, 2_450_00n, 99_999_00n, 1_00_000_00n, 1_24_999_00n, 1_25_000_00n, 99_94_999_00n, 1_00_00_000_00n].map(formatShort))
    .toEqual(["0", "0", "1", "2,450", "99,999", "1L", "1.2L", "1.3L", "99.9L", "1Cr"]);
});
