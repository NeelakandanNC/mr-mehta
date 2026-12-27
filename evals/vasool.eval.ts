/** Everyday words for money coming in, and the near misses that are money going out. */
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { afterAll, describe, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import { todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { complete } from "@/server/sarvam/chat";
import { recentEntries } from "@/server/transactions";

const today = todayIST();
const REPORT = "node_modules/.cache/language-eval/vasool.txt";
mkdirSync("node_modules/.cache/language-eval", { recursive: true });
rmSync(REPORT, { force: true });
afterAll(deleteUsers);

const CASES: [say: string, kind: string, amount: string][] = [
  ["வசூல் 5000 ரூபாய்", "income", "₹5,000"],
  ["இன்னைக்கு 12000 வசூல் ஆச்சு", "income", "₹12,000"],
  ["vasool 5000", "income", "₹5,000"],
  ["innaiku kadaila 8500 vasool", "income", "₹8,500"],
  ["Vassol 3000 rupees today", "income", "₹3,000"],
  ["Vasol 4500 collected cash", "income", "₹4,500"],
  ["wasool 700", "income", "₹700"],
  ["Vassool amount 10000 gpay la vandhuchu", "income", "₹10,000"],
  ["Paid 300 at Vasanth stores", "expense", "₹300"],
  ["kumar kitta irundhu 2000 vasool panninen", "income", "₹2,000"],
  ["aaj 8000 ki vasooli hui", "income", "₹8,000"],
  ["आज दुकान की वसूली 15000 रुपये", "income", "₹15,000"],
  ["today's shop collection 9500", "income", "₹9,500"],
  ["ఈరోజు వసూలు 7000 రూపాయలు", "income", "₹7,000"],
  ["ಇವತ್ತು ವಸೂಲಿ 6000 ರೂಪಾಯಿ", "income", "₹6,000"],
  ["finance kaaran en kitta 2000 vasool pannitu poitan", "expense", "₹2,000"],
  ["movie full paisa vasool, ticket 500 kuduthen", "expense", "₹500"],
];

describe.concurrent("money coming in", () => {
  it.for(CASES)("%s", async ([say, kind, amount], { expect }) => {
    const userId = await createUser();
    const reply = await runAgent({
      complete,
      messages: [{ role: "system", content: systemPrompt(today, { text: say }) }, { role: "user", content: say }],
      context: { userId, batchId: randomUUID(), entryMethod: "voice", today, saved: new Set(), onCard: () => {} },
      onText: () => {},
      onTextReset: () => {},
      sessionId: randomUUID(),
    });
    const saved = (await recentEntries(userId)).map((e) => ({ kind: e.kind, amount: e.amount }));
    appendFileSync(REPORT, `${say} => ${(await recentEntries(userId)).map((e) => [e.kind, e.amount, e.category, e.merchant, e.note].join("/"))} | ${reply}\n`);
    expect(saved).toEqual([{ kind, amount }]);
  });
});
