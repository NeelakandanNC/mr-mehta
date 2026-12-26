import "server-only";
import { sarvamFetch } from "./client";

/** The cards we translate are fixed text, so most requests are repeats. */
const cache = new Map<string, string[]>();

/**
 * Translates English lines with Sarvam Translate, which covers all 22 scheduled languages.
 * Returns null if the lines do not come back one for one, so the caller can keep the English.
 */
export async function translateLines(lines: string[], language: string): Promise<string[] | null> {
  const input = lines.join("\n");
  const key = `${language}\n${input}`;
  const known = cache.get(key);
  if (known) return known;
  const response = await sarvamFetch("/translate", () => ({
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      input,
      source_language_code: "en-IN",
      target_language_code: language,
      model: "sarvam-translate:v1",
    }),
  }));
  const { translated_text } = (await response.json()) as { translated_text: string };
  const result = translated_text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (result.length !== lines.length) return null;
  if (cache.size > 500) cache.clear();
  cache.set(key, result);
  return result;
}
