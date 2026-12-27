import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "./db";
import { getDb } from "@/db";
import { transactionSplits } from "@/db/schema";
import { querySpending, share } from "@/server/spending";
import {
  addTransactions,
  editTransaction,
  getEntries,
  InputError,
  recentEntries,
  undo,
  type NewEntry,
} from "@/server/transactions";

const TODAY = "2026-12-25";
let user: string;

const add = (entries: NewEntry[], userId = user) =>
  addTransactions({ userId, batchId: randomUUID(), entryMethod: "text", entries, today: TODAY });
const month = (userId = user) => querySpending(userId, { period: "this_month" }, TODAY);

beforeEach(async () => {
  user = await createUser();
});
afterAll(deleteUsers);

describe("recording", () => {
  it("saves two expenses from one message", async () => {
    const entries = await add([
      { kind: "expense", amount: "450", category: "food", note: "lunch", source: { method: "upi" } },
      { kind: "expense", amount: "2,000", category: "fuel", source: { method: "cash" } },
    ]);
    expect(entries.map((e) => [e.amount, e.category, e.sources[0].method, e.dateLabel])).toEqual([
      ["₹450", "food", "upi", "Today"],
      ["₹2,000", "fuel", "cash", "Today"],
    ]);
    expect((await month()).total).toBe("₹2,450");
  });

  it("says what it assumed", async () => {
    const [first] = await add([{ kind: "expense", amount: "80", category: "food" }]);
    expect(first.assumptions).toEqual(["Dated today", "You didn't say how you paid"]);
    expect(first.sources[0].method).toBe("unspecified");

    await add([
      { kind: "expense", amount: "90", category: "food", date: TODAY, source: { method: "cash" } },
    ]);
    const [third] = await add([{ kind: "expense", amount: "70", category: "food", date: TODAY }]);
    expect(third.sources[0].method).toBe("cash");
    expect(third.assumptions).toEqual(["Cash, same as your last food entry"]);
  });

  it("reuses a named account whatever the case", async () => {
    const entries = await add([
      { kind: "expense", amount: "10", source: { method: "upi", account_name: "HDFC" } },
      { kind: "expense", amount: "20", source: { method: "debit_card", account_name: "hdfc" } },
      { kind: "expense", amount: "30", source: { method: "upi" } },
    ]);
    expect(entries.map((e) => e.sources[0].account)).toEqual(["HDFC", "HDFC", "HDFC"]);
  });

  it("saves nothing when one entry is wrong", async () => {
    await expect(
      add([
        { kind: "expense", amount: "100" },
        { kind: "expense", amount: "some" },
      ]),
    ).rejects.toThrow(InputError);
    expect(await recentEntries(user)).toEqual([]);
  });

  it("rejects future and impossible dates", async () => {
    await expect(add([{ kind: "expense", amount: "1", date: "2026-12-26" }])).rejects.toThrow(/future/);
    await expect(add([{ kind: "expense", amount: "1", date: "2026-02-30" }])).rejects.toThrow(/real date/);
  });

  it("splits one purchase across accounts, only if the parts add up", async () => {
    const purchase = (upi: string): NewEntry => ({
      kind: "expense",
      amount: "5000",
      category: "shopping",
      splits: [
        { amount: upi, method: "upi" },
        { amount: "3000", method: "credit_card" },
      ],
    });
    const [entry] = await add([purchase("2000")]);
    expect(entry.sources).toHaveLength(2);
    expect((await month()).total).toBe("₹5,000");
    await expect(add([purchase("1500")])).rejects.toThrow(/add up to ₹4,500/);
  });

  it("never stores a full card number or PAN", async () => {
    const [entry] = await add([
      { kind: "expense", amount: "10", note: "card 4111 1111 1111 1234", merchant: "ABCDE1234F" },
    ]);
    expect(entry.note).toBe("card ••••1234");
    expect(entry.merchant).toBe("••••234F");
  });
});

describe("double counting", () => {
  it("does not count a card bill payment as spending again", async () => {
    await add([
      { kind: "expense", amount: "3000", category: "shopping", source: { method: "credit_card" } },
    ]);
    const [bill] = await add([
      {
        kind: "transfer",
        amount: "3000",
        source: { method: "net_banking" },
        to: { method: "credit_card" },
      },
    ]);
    expect((await month()).total).toBe("₹3,000");

    const splits = await getDb()
      .select()
      .from(transactionSplits)
      .where(eq(transactionSplits.transactionId, bill.id));
    expect(splits.reduce((sum, s) => sum + s.amountPaise, 0n)).toBe(0n);
    expect(bill.sources.map((s) => s.method)).toEqual(["net_banking", "credit_card"]);
  });

  it("does not count an ATM withdrawal as spending", async () => {
    await add([
      { kind: "transfer", amount: "5000", source: { method: "debit_card" }, to: { method: "cash" } },
    ]);
    expect((await month()).total).toBe("₹0");
  });

  it.each(["credit card bill", "HDFC credit card payment", "ATM withdrawal"])(
    "sends back %j when it is called an expense",
    async (note) => {
      await expect(add([{ kind: "expense", amount: "100", note }])).rejects.toThrow(/transfer/);
    },
  );

  it("rejects a transfer to the same account", async () => {
    await expect(
      add([
        {
          kind: "transfer",
          amount: "100",
          source: { method: "upi", account_name: "SBI" },
          to: { method: "net_banking", account_name: "SBI" },
        },
      ]),
    ).rejects.toThrow(/different accounts/);
  });

  it("keeps income out of spending", async () => {
    await add([{ kind: "income", amount: "1 lakh", category: "salary" }]);
    expect((await month()).total).toBe("₹0");
  });
});

describe("undo and edit", () => {
  it("undoes the whole last message and nothing else", async () => {
    await add([{ kind: "expense", amount: "10" }]);
    await add([
      { kind: "expense", amount: "20" },
      { kind: "expense", amount: "30" },
    ]);
    expect(await undo(user, "last")).toHaveLength(2);
    expect((await month()).total).toBe("₹10");
    expect(await undo(user, "last")).toHaveLength(1);
    expect(await undo(user, "last")).toEqual([]);
  });

  it("edits the amount in the entry and its split", async () => {
    const [entry] = await add([{ kind: "expense", amount: "450", source: { method: "upi" } }]);
    const edited = await editTransaction(
      user,
      entry.id,
      { amount: "540", source: { method: "cash" }, category: "food" },
      TODAY,
    );
    expect(edited.amount).toBe("₹540");
    expect(edited.sources).toEqual([{ method: "cash", account: "Cash", amount: "₹540" }]);
    expect((await month()).total).toBe("₹540");
  });

  it("keeps both sides of an edited transfer equal", async () => {
    const [entry] = await add([
      { kind: "transfer", amount: "100", source: { method: "upi" }, to: { method: "cash" } },
    ]);
    const edited = await editTransaction(user, entry.id, { amount: "250" }, TODAY);
    expect(edited.sources.map((s) => s.amount)).toEqual(["₹250", "₹250"]);
  });
});

describe("privacy between users", () => {
  it("hides and protects another user's entries", async () => {
    const other = await createUser();
    const [entry] = await add([{ kind: "expense", amount: "999" }]);

    expect(await getEntries(other, [entry.id])).toEqual([]);
    expect(await undo(other, { id: entry.id })).toEqual([]);
    expect(await undo(other, { batchId: entry.batchId })).toEqual([]);
    await expect(editTransaction(other, entry.id, { amount: "1" })).rejects.toThrow(/not found/);
    expect((await month(other)).total).toBe("₹0");
    expect((await month()).total).toBe("₹999");
  });

  it("turns spending into income when it was saved the wrong way round", async () => {
    const [entry] = await add([{ kind: "expense", amount: "5000", category: "food", merchant: "Vassol", source: { method: "cash" } }]);
    const fixed = await editTransaction(user, entry.id, { kind: "income" }, TODAY);
    expect([fixed.kind, fixed.amount, fixed.category, fixed.sources[0].method]).toEqual(["income", "₹5,000", "other", "cash"]);
    expect((await month()).total).toBe("₹0");
    const paise = async () => (await getDb().select().from(transactionSplits).where(eq(transactionSplits.transactionId, entry.id))).map((x) => x.amountPaise);
    expect(await paise()).toEqual([500000n]);
    // Back again, with a new amount at the same time.
    await editTransaction(user, entry.id, { kind: "expense", amount: "40", category: "food" }, TODAY);
    expect(await paise()).toEqual([-4000n]);
    expect((await month()).total).toBe("₹40");
  });

  it("does not switch a transfer", async () => {
    const [entry] = await add([{ kind: "transfer", amount: "500", source: { method: "debit_card" }, to: { method: "cash" } }]);
    await expect(editTransaction(user, entry.id, { kind: "income" }, TODAY)).rejects.toThrow(/switched/);
  });
});

describe("spending summary", () => {
  it("groups by category, largest first, inside the period", async () => {
    await add([
      { kind: "expense", amount: "100", category: "food" },
      { kind: "expense", amount: "200", category: "fuel", date: "2026-12-01" },
      { kind: "expense", amount: "50", category: "food", date: "2026-11-30" },
    ]);
    const result = await month();
    expect(result.categories.map((c) => [c.category, c.amount, c.share, c.width])).toEqual([
      ["fuel", "₹200", "66.7", 100],
      ["food", "₹100", "33.3", 50],
    ]);
    expect((await querySpending(user, { period: "last_month" }, TODAY)).total).toBe("₹50");
  });

  it("rounds shares without floats", () => {
    expect(share(1n, 3n)).toBe("33.3");
    expect(share(2n, 3n)).toBe("66.7");
    expect(share(5n, 5n)).toBe("100.0");
    expect(share(0n, 0n)).toBe("0.0");
  });
});
