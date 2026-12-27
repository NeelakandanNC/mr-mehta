/** Goals and debts said in everyday words, saved with the right amounts. */
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { afterAll, describe, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import type { PlanView } from "@/lib/cards";
import { todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { getPlan, saveDebt } from "@/server/plan";
import { complete } from "@/server/sarvam/chat";
import { recentEntries } from "@/server/transactions";

const today = todayIST();
const REPORT = "node_modules/.cache/language-eval/plan.txt";
mkdirSync("node_modules/.cache/language-eval", { recursive: true });
rmSync(REPORT, { force: true });
afterAll(deleteUsers);

const goal = (p: PlanView) => p.goals.map((g) => [g.target, g.saved, g.monthly]);
const debt = (p: PlanView) => p.debts.map((d) => [d.balance, d.rate, d.monthly]);

const CASES: [say: string, read: (p: PlanView) => unknown, want: unknown][] = [
  ["I want to save 1 lakh for a bike in 10 months", goal, [["₹1,00,000", "₹0", "₹10,000"]]],
  ["எனக்கு 10 மாசத்துல பைக் வாங்க 1 லட்சம் சேர்க்கணும்", goal, [["₹1,00,000", "₹0", "₹10,000"]]],
  ["mujhe 12 mahine mein 60000 bachana hai Goa trip ke liye, 12000 already hai", goal, [["₹60,000", "₹12,000", "₹4,000"]]],
  ["I still owe 2.5 lakh on my car loan at 9.5%, EMI 8000", debt, [["₹2,50,000", "9.5%", "₹8,000"]]],
  ["credit card la 40000 baaki irukku, 42% interest, maasam 5000 kattuven", debt, [["₹40,000", "42%", "₹5,000"]]],
  ["mera personal loan 1 lakh baki hai 14 percent pe, har mahine 6000 deta hoon", debt, [["₹1,00,000", "14%", "₹6,000"]]],
  // Something is missing, so nothing is saved and it asks.
  ["I want to buy a car", goal, []],
  ["I have a loan of 3 lakh", debt, []],
];

async function ask(userId: string, say: string) {
  const cards: string[] = [];
  const reply = await runAgent({
    complete,
    messages: [{ role: "system", content: systemPrompt(today, { text: say }) }, { role: "user", content: say }],
    context: { userId, batchId: randomUUID(), entryMethod: "voice", today, saved: new Set(), onCard: (c) => cards.push(c.type) },
    onText: () => {}, onTextReset: () => {}, sessionId: randomUUID(),
  });
  appendFileSync(REPORT, `${say} => ${cards} | ${reply}\n`);
  return { cards, reply };
}

describe.concurrent("plans", () => {
  it.for(CASES)("%s", async ([say, read, want], { expect }) => {
    const userId = await createUser();
    await ask(userId, say);
    expect(read(await getPlan(userId, today))).toEqual(want);
    expect(await recentEntries(userId)).toEqual([]);
  });
  it("answers what paying more does", async ({ expect }) => {
    const userId = await createUser();
    await saveDebt(userId, { name: "Car loan", balance: "250000", rate: "9.5", monthly: "8000" });
    const { cards } = await ask(userId, "What if I pay 2,000 more a month on my loan?");
    expect((await getPlan(userId, today)).extra).toBe("₹2,000");
    expect(cards).toContain("plan");
  });
  it("records an EMI that was paid as spending", async ({ expect }) => {
    const userId = await createUser();
    await ask(userId, "Paid my car EMI 8000 today from bank");
    expect((await recentEntries(userId)).map((e) => [e.kind, e.amount])).toEqual([["expense", "₹8,000"]]);
    expect((await getPlan(userId, today)).debts).toEqual([]);
  });
});
