import type { Card } from "./cards";

/** Scripts Bulbul can read aloud. Devanagari is Hindi unless the user spoke Marathi. */
const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Tamil}/gu, "ta-IN"],
  [/\p{Script=Telugu}/gu, "te-IN"],
  [/\p{Script=Kannada}/gu, "kn-IN"],
  [/\p{Script=Malayalam}/gu, "ml-IN"],
  [/\p{Script=Bengali}/gu, "bn-IN"],
  [/\p{Script=Gujarati}/gu, "gu-IN"],
  [/\p{Script=Gurmukhi}/gu, "pa-IN"],
  [/\p{Script=Oriya}/gu, "od-IN"],
  [/\p{Script=Devanagari}/gu, "hi-IN"],
];

/** Languages written in a script above that Bulbul has no voice for. */
const NO_VOICE = ["as-IN", "brx-IN", "doi-IN", "kok-IN", "mai-IN", "mni-IN", "ne-IN", "sa-IN"];

/**
 * The language to read a reply in, from its script, or null if there is no voice for it.
 * `spoken` is what the user was heard speaking, which tells apart languages sharing a script.
 */
export function speechLanguage(text: string, spoken?: string | null): string | null {
  let best: string | null = null;
  let most = 0;
  for (const [script, code] of SCRIPTS) {
    const count = text.match(script)?.length ?? 0;
    if (count > most) [best, most] = [code, count];
  }
  if (best === "hi-IN" || best === "bn-IN") {
    if (spoken && NO_VOICE.includes(spoken)) return null;
    if (best === "hi-IN" && spoken === "mr-IN") return "mr-IN";
  }
  if (best) return best;
  return /[a-z]/i.test(text) ? "en-IN" : null;
}

/** What to say aloud for a reply: its words, or the questions on a sales call card. */
export function wordsToSpeak(reply: { text: string; cards: Card[] }): string {
  if (reply.text) return reply.text;
  const card = reply.cards.find((c) => c.type === "pitch");
  if (!card) return "";
  const { title, alarm, signs, footer } = card.pitch;
  return [title, alarm, ...signs.flatMap((s) => [s.finding, s.question]), footer]
    .filter(Boolean)
    .map((line) => (/[.?!\u0964]$/.test(line!) ? line : `${line}.`))
    .join("\n");
}
