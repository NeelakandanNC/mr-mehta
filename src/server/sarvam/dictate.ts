import "server-only";
import { sarvamFetch } from "./client";

const VOCABULARY = ["ULIP", "LIC", "SIP", "NFO", "FD", "NPS", "mutual fund", "relationship manager", "lock-in", "premium"];

/**
 * Sarvam Dictate: for someone retelling a long call. Unlike a transcript, it drops
 * the "um"s, repeats and false starts, and keeps the corrected version.
 */
export async function dictate(audio: Blob): Promise<{ transcript: string; language: string | null }> {
  const type = audio.type.split(";")[0] || "audio/webm";
  const bytes = await audio.arrayBuffer();
  const response = await sarvamFetch("/v2/dictate", () => {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), `clip.${type.includes("mp4") ? "mp4" : "webm"}`);
    form.append("language_code", "auto");
    form.append("mode", "codemix");
    form.append("vocabulary", JSON.stringify(VOCABULARY.map((word) => ({ word }))));
    form.append("context", JSON.stringify({ text: "Someone retells a sales call about a bank or insurance product." }));
    return { body: form };
  });
  const result = (await response.json()) as { text?: string; language_code?: string | null };
  return { transcript: result.text?.trim() ?? "", language: result.language_code ?? null };
}
