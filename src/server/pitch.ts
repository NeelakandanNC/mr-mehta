import "server-only";
import type { PitchView } from "@/lib/cards";
import { speechLanguage } from "@/lib/speech";
import { LANGUAGES } from "@/lib/languages";
import { decide, type Question } from "./sarvam/decide";
import { SarvamError } from "./sarvam/client";
import { translateLines } from "./sarvam/translate";

/**
 * What Prism looks for in a retold sales call. The words shown are fixed, so nothing
 * is made up. They avoid "you" and "I", which translate into a rude or gendered form.
 */
export const SIGNS = {
  promised: {
    ask: "Did the seller promise, guarantee or strongly suggest a certain return or profit?",
    finding: "The seller promised a profit.",
    question: "Please write down this profit as guaranteed, and sign it.",
  },
  locked: {
    ask: "Is the money locked in, or must the person keep paying, for a year or longer?",
    finding: "The money gets locked in.",
    question: "If this is stopped after one year, how many rupees come back?",
  },
  mixed: {
    ask: "Does the product mix life insurance with saving or investing, such as a ULIP, endowment or money-back plan?",
    finding: "It mixes insurance with investing.",
    question: "Out of the first year's payment, how many rupees are actually invested?",
  },
  rushed: {
    ask: "Did the seller push for a quick decision, for example by saying the offer ends soon?",
    finding: "There is a push to decide quickly.",
    question: "Please email the full document, so there is a week to read it.",
  },
  no_cost: {
    ask: "Is it true that the seller said nothing about fees, charges or commission?",
    finding: "Nothing was said about the cost.",
    question: "How many rupees do the seller and the bank earn from this sale?",
  },
  no_risk: {
    ask: "Is it true that the seller said nothing about risk or the chance of losing money?",
    finding: "Nothing was said about the risk.",
    question: "How many rupees could be lost in a bad year?",
  },
} as const;

const SECRETS = "Did the caller ask for an OTP, PIN, password, card number, or to install an app or share the phone's screen?";
const ALARM = "This looks like a fraud. A real bank never asks for an OTP, PIN or password. If one was shared, please call the bank now, then the cybercrime helpline on 1930.";
const TITLE = "Questions to ask before saying yes";
const CLEAR = "Nothing stood out. Please still ask for everything in writing.";
const STOP = "Please stop and check";
const HANG_UP = "Please hang up. Call the bank back on the number printed on the card or passbook.";
const FOOTER = "There is no need to agree today. Please read everything first, then call back.";
const LIKELY = 0.6;

const BANK_DEPOSIT = "Is the offer only a fixed deposit, recurring deposit or savings account held at a bank?";
/** A bank deposit really does promise its rate, so these would be false alarms. */
const NOT_FOR_DEPOSITS = ["promised", "no_risk"];

export async function checkPitch(text: string, spoken?: string | null): Promise<PitchView> {
  const questions: Record<string, Question> = {
    secrets: { type: "noul", instructions: SECRETS },
    bank_deposit: { type: "noul", instructions: BANK_DEPOSIT },
  };
  for (const [id, sign] of Object.entries(SIGNS)) questions[id] = { type: "noul", instructions: sign.ask };
  const answers = await decide({ sales_call_as_retold_by_the_customer: text }, questions);
  const chance = (id: string) => {
    const answer = answers[id];
    return answer?.type === "noul" ? answer.noul : 0;
  };

  const alarm = chance("secrets") >= LIKELY ? ALARM : null;
  const isDeposit = chance("bank_deposit") >= LIKELY;
  // Nobody should be weighing up questions while a fraud is under way.
  const found = (alarm ? [] : Object.entries(SIGNS))
    .filter(([id]) => !(isDeposit && NOT_FOR_DEPOSITS.includes(id)))
    .map(([id, { finding, question }]) => ({ finding, question, sure: Math.round(chance(id) * 100) }))
    .filter((s) => s.sure >= LIKELY * 100)
    .sort((a, b) => b.sure - a.sure);
  const english: PitchView = { title: alarm ? STOP : TITLE, signs: found, alarm, footer: alarm ? HANG_UP : found.length ? FOOTER : CLEAR, language: "en-IN" };

  const script = speechLanguage(text);
  // Someone typing in English letters reads English letters.
  const language = spoken && LANGUAGES[spoken] ? spoken : script;
  if (!language || language === "en-IN") return english;
  const lines = [english.title, english.footer, ...(alarm ? [alarm] : []), ...found.flatMap((s) => [s.finding, s.question])];
  const translated = await translateLines(lines, language).catch((error) => {
    if (error instanceof SarvamError) return null; // English is better than nothing
    throw error;
  });
  if (!translated) return english;
  const [title, footer, ...rest] = translated;
  const alarmText = alarm ? rest.shift()! : null;
  return {
    title,
    footer,
    alarm: alarmText,
    language,
    signs: found.map((s, i) => ({ sure: s.sure, finding: rest[i * 2], question: rest[i * 2 + 1] })),
  };
}
