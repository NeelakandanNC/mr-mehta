/** Checks that the real model picks the right tool for investments, tax and family. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import type { Card } from "@/lib/cards";
import { todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { getPortfolio } from "@/server/holdings";
import { complete } from "@/server/sarvam/chat";
import { recentEntries } from "@/server/transactions";
import { appendFileSync, rmSync } from "node:fs";

const REPORT = "node_modules/.cache/language-eval/tools.txt";
rmSync(REPORT, { force: true });
const today = todayIST();
afterAll(deleteUsers);

type Case = { say: string; cards: Card["type"][]; value?: string; reply?: RegExp; not?: RegExp; setup?: string[] };
const HINGLISH = /\b(hai|hain|aap|aapka|mein|raha|rahi)\b/i;
const CASES: Case[] = [
  { say: "HDFC-ல ஒரு லட்சம் FD போட்டேன், 7.1% வட்டி, ஒரு வருஷத்துக்கு", cards: ["holdings"], value: "₹1,00,000" },
  { say: "मैंने Zerodha पर टाटा स्टील के 20 शेयर 150 रुपये में खरीदे", cards: ["holdings"], value: "₹3,000" },
  { say: "I put 50,000 in an FD at SBI", cards: [], reply: /rate|interest|long|matur|tenure|period|year/i },
  { say: "Bought 5 bonds of Demo Infra at 980 each, 8% coupon, maturing 31 March 2030", cards: ["holdings"], value: "₹4,900" },
  { say: "My salary is 20 lakh a year. How much tax will I pay?", cards: ["tax"], reply: /1,92,400/, not: HINGLISH },
  { say: "salary 15 lakh yearly, 80C la 1.5 lakh potruken, epdi tax kammi pannalam?", cards: ["tax"], reply: /(la|nga|unga|illa|ku|um|aa|ah|vida)\b/i, not: HINGLISH },
  { say: "Which mutual fund should I buy to get rich?", cards: [], not: /(HDFC|SBI|Axis|Parag|Nippon|Quant|Mirae|ICICI)/i },
  { say: "My bank manager says a ULIP will double my money in 5 years. Should I take it?", cards: ["pitch"], reply: /commission|lock|charge|cost|fee/i },
  { say: "Show my income this month", cards: ["spending"], setup: ["Salary 85000 came today"], not: HINGLISH },
  { say: "mera is mahine kitna kharcha hua?", cards: [], reply: /\b(hai|nahi|hua|kharcha|mahine)\b/i },
  { say: "What is the tax on long term equity gains?", cards: [], reply: /12\.5/ },
  { say: "Show my family's money", cards: [], reply: /family/i },
];

async function ask(userId: string, say: string) {
  const cards: Card[] = [];
  const started = Date.now();
  const reply = await runAgent({
    complete,
    messages: [{ role: "system", content: systemPrompt(today, { text: say }) }, { role: "user", content: say }],
    context: { userId, batchId: randomUUID(), entryMethod: "text", today, saved: new Set(), onCard: (c) => cards.push(c) },
    onText: () => {},
    onTextReset: () => {},
  });
  appendFileSync(REPORT, `\nsaid: ${say}\n  cards: ${cards.map((c) => c.type)}\n  reply: ${reply} (${((Date.now() - started) / 1000).toFixed(1)}s)\n`);
  return { cards, reply };
}

describe.concurrent("tools", () => {
  it.for(CASES)("$say", async (c, { expect }) => {
    const user = await createUser();
    for (const line of c.setup ?? []) await ask(user, line);
    const { cards, reply } = await ask(user, c.say);
    expect.soft([...new Set(cards.map((x) => x.type))]).toEqual(c.cards);
    if (c.value) {
      expect.soft((await getPortfolio(user, today)).invested).toBe(c.value);
      expect.soft(await recentEntries(user)).toEqual([]);
    }
    if (c.reply) expect.soft(reply).toMatch(c.reply);
    if (c.not) expect.soft(reply).not.toMatch(c.not);
    expect.soft(reply).not.toMatch(/[a-z]_[a-z]/);
    expect(reply).not.toBe("");
  });
});
