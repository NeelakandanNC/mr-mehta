/** Checks that a reply sticks to the newest message when the chat already has other topics in it. */
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { afterAll, describe, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import type { Card } from "@/lib/cards";
import { todayIST } from "@/lib/date";
import { pastTurns } from "@/server/agent/history";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { checkPitch } from "@/server/pitch";
import { complete } from "@/server/sarvam/chat";
import { recentEntries } from "@/server/transactions";

const REPORT = "node_modules/.cache/language-eval/history.txt";
mkdirSync("node_modules/.cache/language-eval", { recursive: true });
rmSync(REPORT, { force: true });
const today = todayIST();
afterAll(deleteUsers);

type Past = Parameters<typeof pastTurns>[0];
const user = (text: string): Past[number] => ({ role: "user", text, cards: [] });
const reply = (text: string, cards: Card[] = []): Past[number] => ({ role: "assistant", text, cards });
const call = async (text: string, language: string) => [user(text), reply("", [{ type: "pitch", pitch: await checkPitch(text, language) }])];
const scam = () => call("बैंक से फ़ोन आया, बोले केवाईसी बंद हो जाएगा, अभी ओटीपी बताइए", "hi-IN");
const ulip = () => call("The bank manager offered a ULIP with guaranteed 12 percent returns, one lakh every year for five years, and said it closes today.", "en-IN");
const CALL = /OTP|PIN\b|ULIP|guarantee|fraud|1930|மோசடி|வங்கி அழைப்பு|धोखा/i;

type Case = { name: string; past: () => Promise<Past>; say: string; saved: string[]; not?: RegExp; reply?: RegExp };
const CASES: Case[] = [
  { name: "expenses after a scam call", past: scam, say: "லஞ்சுக்கு 450 UPI, பெட்ரோலுக்கு 2000 ரொக்கம்", saved: ["₹2,000", "₹450"], not: CALL },
  { name: "expense after a sales call", past: ulip, say: "Paid 300 for an auto", saved: ["₹300"], not: CALL },
  { name: "question after a scam call", past: scam, say: "How much did I spend this month?", saved: [], not: CALL },
  { name: "expense after a tax answer", past: async () => [user("My salary is 20 lakh. How much tax?"), reply("You will pay ₹1,92,400 in the new regime.")], say: "Paid 300 for an auto", saved: ["₹300"], not: /tax|regime|1,92,400/i },
  { name: "expense after one that is already saved", past: async () => [user("Paid 500 for dinner"), reply("Saved your dinner.", [])], say: "Paid 300 for an auto", saved: ["₹300"], not: /dinner|500/i },
  { name: "expense after a message that failed", past: async () => [user("Paid 500 for dinner")], say: "Paid 300 for an auto", saved: ["₹300"], not: /dinner|500/i },
  { name: "follow-up on the sales call", past: ulip, say: "What was the biggest problem with that plan?", saved: [], reply: /return|lock|guarantee|promise|cost|commission|insurance|year/i },
];

describe.concurrent("stays on topic", () => {
  it.for(CASES.flatMap((c) => [1, 2, 3].map((n) => ({ ...c, name: `${c.name} ${n}` }))))("$name", async (c, { expect }) => {
    const userId = await createUser();
    const text = await runAgent({
      complete,
      messages: [{ role: "system", content: systemPrompt(today, { text: c.say }) }, ...pastTurns(await c.past()), { role: "user", content: c.say }],
      context: { userId, batchId: randomUUID(), entryMethod: "text", today, saved: new Set(), onCard: () => {} },
      onText: () => {},
      onTextReset: () => {},
      sessionId: randomUUID(),
    });
    appendFileSync(REPORT, `${c.name}: ${text}\n`);
    expect.soft((await recentEntries(userId)).map((e) => e.amount).sort()).toEqual([...c.saved].sort());
    if (c.not) expect.soft(text).not.toMatch(c.not);
    if (c.reply) expect.soft(text).toMatch(c.reply);
    expect(text).not.toBe("");
  });
});
