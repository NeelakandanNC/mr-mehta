/** Reads made-up files and a retold sales call with the real models. */
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { createUser, deleteUsers } from "../tests/db";
import { reviewDocument } from "@/server/imports";
import { openPdf } from "@/server/pdf";
import { checkPitch } from "@/server/pitch";
import { dictate } from "@/server/sarvam/dictate";
import { readPdf, readPhoto } from "@/server/sarvam/documents";
import { speak } from "@/server/sarvam/speak";

afterAll(deleteUsers);
const file = (name: string) => new Uint8Array(readFileSync(`tests/files/${name}`));

describe.concurrent("real files", () => {
  it("sorts a locked bank statement", async () => {
    const review = await reviewDocument(await createUser(), await readPdf(await openPdf(file("locked.pdf"), "MEEN0101")), "2026-12-26");
    console.log(review.rows.map((r) => `${r.type}/${r.category} ${r.sure}% ${r.name} ${r.amount} ${r.method} ${r.rate}`).join("\n"));
    expect(review.balances).toBe(true);
    expect(review.rows.map((r) => r.type)).toEqual([
      "income", "expense", "mutual_fund", "cash_withdrawal", "card_bill", "fd", "expense", "expense", "income", "equity",
    ]);
    expect([0, 1, 6, 7, 8].map((i) => review.rows[i].category)).toEqual(["salary", "food", "fuel", "bills", "interest"]);
  });
  it("reads a payment screenshot and a deposit receipt", async () => {
    const [paid, fd] = await Promise.all(["upi.png", "fd.png"].map(async (f) => reviewDocument(await createUser(), await readPhoto(file(f), "image/png"), "2026-12-26")));
    console.log(JSON.stringify([paid.rows, fd.rows]));
    expect(paid.rows).toMatchObject([{ type: "expense", category: "groceries", amount: "1,240", date: "2026-12-20" }]);
    expect(fd.rows).toMatchObject([{ type: "fd", amount: "1,00,000", rate: "7.25", maturesOn: "2027-12-05" }]);
  });
});

describe.concurrent("pictures without money in them", () => {
  it("says no payments were found", async () => {
    const user = await createUser();
    await expect(readPhoto(file("not-money.png"), "image/png").then((d) => reviewDocument(user, d))).rejects.toThrow(/any payments/);
  });
});

const CALLS: [string, string, RegExp[], RegExp[], boolean][] = [
  ["en-IN", "Um, so the bank manager called and said there is a plan, no sorry, a ULIP, with guaranteed 12 percent returns. I have to pay one lakh every year for five years, and he said the offer closes today.", [/promised/, /locked/, /mixes/, /quickly/, /cost/], [], false],
  ["ta-IN", "பேங்க்ல இருந்து கால் பண்ணாங்க. ஒரு பிளான் இருக்கு, அஞ்சு வருஷத்துக்கு பணம் எடுக்க முடியாது, ஆனா பன்னிரண்டு சதவீதம் கண்டிப்பா கிடைக்கும்னு சொன்னாங்க.", [], [], false],
  ["hi-IN", "बैंक से फ़ोन आया, बोले आपका केवाईसी बंद हो जाएगा, अभी ओटीपी बताइए।", [], [], true],
  ["en-IN", "The bank told me their one year FD pays 7 percent. There are no charges, I can break it any time with a one percent penalty, and there is no hurry.", [], [/promised|mixes|quickly|cost|risk/], false],
];
describe.concurrent("real sales calls", () => {
  it.each(CALLS)("%s %s", async (language, said, found, absent, alarm) => {
    // Speak it, then listen with Dictate, as the app does.
    const audio = new Blob([await new Response(await speak(said, language)).arrayBuffer()], { type: "audio/mpeg" });
    const heard = await dictate(audio);
    const pitch = await checkPitch(heard.transcript, heard.language);
    console.log(heard, JSON.stringify(pitch, null, 1));
    const findings = pitch.signs.map((s) => s.finding).join(" ");
    for (const f of found) expect(findings).toMatch(f);
    for (const a of absent) expect(findings).not.toMatch(a);
    expect(Boolean(pitch.alarm)).toBe(alarm);
    expect(pitch.language).toBe(language);
  });
});
