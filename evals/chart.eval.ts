/** Checks that the real model draws the chart that fits the question. */
import { randomUUID } from "node:crypto";
import { appendFileSync, rmSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import type { Card, ChartView } from "@/lib/cards";
import { todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { seedDemo } from "@/server/demo";
import { complete } from "@/server/sarvam/chat";

const REPORT = "node_modules/.cache/language-eval/chart.txt";
rmSync(REPORT, { force: true });
const today = todayIST();
let user: string;
beforeAll(async () => {
  user = await createUser();
  await seedDemo(user);
}, 60_000);
afterAll(deleteUsers);

const CASES: { say: string; form: ChartView["form"] | "spending"; title: RegExp; panels?: number }[] = [
  { say: "How has my food spending been over the last few months?", form: "columns", title: /food, month by month/ },
  { say: "பெட்ரோல் செலவு கடந்த சில மாதங்களா எப்படி இருக்கு?", form: "columns", title: /fuel, month by month/ },
  { say: "pichle 3 mahine mein kitna bacha? kamai aur kharcha dono dikhao", form: "columns", title: /Income and spending, month/ },
  { say: "Am I spending more this month than last month?", form: "pairs", title: /Spending/ },
  { say: "Compare groceries and fuel over 6 months", form: "columns", title: /groceries and fuel, month/, panels: 2 },
  { say: "Which day of the week do I spend the most?", form: "columns", title: /day of the week/ },
  { say: "How much do I pay by UPI, cash and card?", form: "bars", title: /way of paying/ },
  { say: "Where did my money go this month?", form: "spending", title: /./ },
];

describe.concurrent("charts", () => {
  it.for(CASES)("$say", async (c, { expect }) => {
    const cards: Card[] = [];
    const started = Date.now();
    const reply = await runAgent({
      complete,
      messages: [{ role: "system", content: systemPrompt(today, { text: c.say }) }, { role: "user", content: c.say }],
      context: { userId: user, batchId: randomUUID(), entryMethod: "text", today, saved: new Set(), onCard: (x) => cards.push(x) },
      onText: () => {},
      onTextReset: () => {},
    });
    const chart = cards.find((x) => x.type === "chart")?.chart;
    appendFileSync(REPORT, `\nsaid: ${c.say}\n  cards: ${cards.map((x) => (x.type === "chart" ? `${x.chart.form}: ${x.chart.title} (${x.chart.periodLabel})` : x.type))}\n  reply: ${reply} (${((Date.now() - started) / 1000).toFixed(1)}s)\n`);
    expect.soft(cards).toHaveLength(1);
    expect.soft(chart?.form ?? cards[0]?.type).toBe(c.form);
    if (chart) expect.soft(chart.title).toMatch(c.title);
    if (c.panels) expect.soft(chart?.panels).toHaveLength(c.panels);
  });
});
