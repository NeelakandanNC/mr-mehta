/**
 * Speaks each sentence with Bulbul, sends the audio through the same path as
 * the app (Saaras, then Sarvam 105B with tools) and checks what was saved.
 */
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterAll, describe, it, type ExpectStatic } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import type { Card } from "@/lib/cards";
import { addDays, todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { complete } from "@/server/sarvam/chat";
import { sarvamFetch } from "@/server/sarvam/client";
import { transcribe } from "@/server/sarvam/transcribe";
import { recentEntries } from "@/server/transactions";

const today = todayIST();
const yesterday = addDays(today, -1);

type Want = {
  kind: "expense" | "income" | "transfer";
  rupees: number;
  category?: string[];
  method?: string;
  date?: string;
};
type Case = { lang: string; say: string; want: Want[]; card?: Card["type"]; script?: RegExp };

const TA = /[\u0b80-\u0bff]/;
const HI = /[\u0900-\u097f]/;

const SPOKEN: Case[] = [
  {
    lang: "ta-IN",
    say: "நேத்து பெட்ரோலுக்கு ரெண்டாயிரம் ரூபாய் cash கொடுத்தேன், மதிய சாப்பாட்டுக்கு நானூத்தி அம்பது ரூபாய் UPI-ல கட்டினேன்",
    want: [
      { kind: "expense", rupees: 2000, category: ["fuel"], method: "cash", date: yesterday },
      { kind: "expense", rupees: 450, category: ["food"], method: "upi" },
    ],
    script: TA,
  },
  { lang: "ta-IN", say: "இந்த மாசம் சம்பளம் எண்பத்தஞ்சாயிரம் ரூபாய் வந்துச்சு", want: [{ kind: "income", rupees: 85000, category: ["salary"] }], script: TA },
  { lang: "ta-IN", say: "Credit card bill பன்னிரண்டாயிரம் ரூபாய் bank account-ல இருந்து கட்டிட்டேன்", want: [{ kind: "transfer", rupees: 12000 }], script: TA },
  { lang: "ta-IN", say: "இந்த மாசம் என் பணம் எல்லாம் எங்கே போச்சு?", want: [], script: TA },
  { lang: "hi-IN", say: "कल सब्ज़ी के तीन सौ बीस रुपये दिए", want: [{ kind: "expense", rupees: 320, category: ["groceries"], date: yesterday }], script: HI },
  { lang: "hi-IN", say: "आज ATM से पाँच हज़ार रुपये निकाले", want: [{ kind: "transfer", rupees: 5000 }], script: HI },
  { lang: "hi-IN", say: "मुझे डेढ़ लाख रुपये का बोनस मिला", want: [{ kind: "income", rupees: 150000, category: ["salary", "other"] }], script: HI },
  { lang: "hi-IN", say: "साढ़े तीन हज़ार का बिजली का बिल UPI से भरा", want: [{ kind: "expense", rupees: 3500, category: ["bills"], method: "upi" }], script: HI },
  { lang: "en-IN", say: "I spent twelve hundred and fifty rupees on groceries with my HDFC credit card", want: [{ kind: "expense", rupees: 1250, category: ["groceries"], method: "credit_card" }] },
  { lang: "te-IN", say: "నిన్న పెట్రోల్ కి పదిహేను వందల రూపాయలు క్యాష్ ఇచ్చాను", want: [{ kind: "expense", rupees: 1500, category: ["fuel"], method: "cash", date: yesterday }], script: /[\u0c00-\u0c7f]/ },
  { lang: "kn-IN", say: "ಊಟಕ್ಕೆ ಇನ್ನೂರ ಐವತ್ತು ರೂಪಾಯಿ UPI ಮಾಡಿದೆ", want: [{ kind: "expense", rupees: 250, category: ["food"], method: "upi" }], script: /[\u0c80-\u0cff]/ },
  { lang: "ml-IN", say: "ഉച്ചഭക്ഷണത്തിന് മുന്നൂറ് രൂപ ജിപേ ചെയ്തു", want: [{ kind: "expense", rupees: 300, category: ["food"], method: "upi" }], script: /[\u0d00-\u0d7f]/ },
  { lang: "mr-IN", say: "काल भाजीसाठी दोनशे ऐंशी रुपये दिले", want: [{ kind: "expense", rupees: 280, category: ["groceries"], date: yesterday }], script: HI },
  { lang: "bn-IN", say: "আজ বাজারে সাড়ে পাঁচশো টাকা খরচ হয়েছে", want: [{ kind: "expense", rupees: 550, category: ["groceries", "shopping"] }], script: /[\u0980-\u09ff]/ },
  { lang: "gu-IN", say: "રિક્ષા માટે એંસી રૂપિયા રોકડા આપ્યા", want: [{ kind: "expense", rupees: 80, category: ["transport"], method: "cash" }], script: /[\u0a80-\u0aff]/ },
  { lang: "pa-IN", say: "ਦਵਾਈ ਲਈ ਛੇ ਸੌ ਰੁਪਏ ਦਿੱਤੇ", want: [{ kind: "expense", rupees: 600, category: ["health"] }], script: /[\u0a00-\u0a7f]/ },
];

const LATIN = /^[^\u0900-\u0dff]*$/;
const TYPED: Case[] = [
  { lang: "Hinglish", say: "bhai kal dhai hazaar ka petrol dalwaya cash se", want: [{ kind: "expense", rupees: 2500, category: ["fuel"], method: "cash", date: yesterday }], script: LATIN },
  { lang: "Tanglish", say: "innaiku auto ku 120 rooba kuduthen, tea ku 30", want: [{ kind: "expense", rupees: 120, category: ["transport"] }, { kind: "expense", rupees: 30, category: ["food"] }], script: LATIN },
  { lang: "English", say: "I'm planning to buy a phone for 60000 next month", want: [], script: LATIN },
  { lang: "English", say: "spent some money on snacks", want: [], script: LATIN },
];

async function speak(text: string, lang: string): Promise<Blob> {
  const dir = "node_modules/.cache/language-eval";
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/${createHash("sha1").update(lang + text).digest("hex")}.wav`;
  if (!existsSync(file)) {
    const response = await sarvamFetch("/text-to-speech", () => ({
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, language_code: lang, model: "bulbul:v3", speaker: "priya", speech_sample_rate: 16000 }),
    }));
    const { audios } = (await response.json()) as { audios: string[] };
    writeFileSync(file, Buffer.from(audios[0], "base64"));
  }
  return new Blob([readFileSync(file)], { type: "audio/wav" });
}

const REPORT = "node_modules/.cache/language-eval/report.txt";
rmSync(REPORT, { force: true });

async function check(
  expect: ExpectStatic,
  testCase: Case,
  text: string,
  entryMethod: "voice" | "text",
  language?: string | null,
) {
  const user = await createUser();
  const cards: Card[] = [];
  const started = Date.now();
  const reply = await runAgent({
    complete,
    messages: [
      { role: "system", content: systemPrompt(today, { text, language }) },
      { role: "user", content: text },
    ],
    context: { userId: user, batchId: randomUUID(), entryMethod, today, saved: new Set(), onCard: (c) => cards.push(c) },
    onText: () => {},
    onTextReset: () => {},
  });
  const saved = (await recentEntries(user)).map((e) => ({
    kind: e.kind,
    rupees: Number(e.amountPaise) / 100,
    category: e.category,
    methods: e.sources.map((s) => s.method),
    date: e.occurredOn,
  }));
  mkdirSync("node_modules/.cache/language-eval", { recursive: true });
  appendFileSync(
    REPORT,
    `\n[${testCase.lang}] said:  ${testCase.say}\n  heard: ${text}\n  saved: ${JSON.stringify(saved)}\n  reply: ${reply}  (${((Date.now() - started) / 1000).toFixed(1)}s)\n`,
  );

  expect(saved).toHaveLength(testCase.want.length);
  for (const want of testCase.want) {
    const match = saved.find((s) => s.rupees === want.rupees);
    expect(match, `an entry of ₹${want.rupees}`).toBeDefined();
    expect.soft(match!.kind).toBe(want.kind);
    if (want.category) expect.soft(want.category).toContain(match!.category);
    if (want.method) expect.soft(match!.methods).toContain(want.method);
    if (want.date) expect.soft(match!.date).toBe(want.date);
  }
  expect(reply).not.toBe("");
  if (testCase.script) expect.soft(reply, "reply is in the user's script").toMatch(testCase.script);
}

afterAll(deleteUsers);

describe.concurrent("spoken", () => {
  it.for(SPOKEN)("$lang $say", async (testCase, { expect }) => {
    const { transcript, language } = await transcribe(await speak(testCase.say, testCase.lang));
    await check(expect, testCase, transcript, "voice", language);
  });
});
describe.concurrent("typed", () => {
  it.for(TYPED)("$lang $say", (testCase, { expect }) =>
    check(expect, testCase, testCase.say, "text"),
  );
});
