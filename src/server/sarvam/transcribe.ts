import "server-only";
import { sarvamFetch } from "./client";

/** Names that are easy to mishear. The API accepts up to 50. */
const KEYTERMS = [
  "UPI", "GPay", "PhonePe", "Paytm", "FD", "SIP", "EMI", "NPS", "PPF", "HDFC", "ICICI", "SBI",
  "Axis", "Kotak", "Zomato", "Swiggy", "Blinkit", "Zepto", "BigBasket", "Ola", "Uber", "Rapido",
];

/** One clip of up to 30 seconds. The spoken language is detected. */
export async function transcribe(
  audio: Blob,
): Promise<{ transcript: string; language: string | null }> {
  // "audio/webm;codecs=opus" -> "audio/webm"
  const type = audio.type.split(";")[0] || "audio/webm";
  const extension = type.includes("mp4") ? "mp4" : (type.split("/")[1] ?? "webm");
  const bytes = await audio.arrayBuffer();

  const response = await sarvamFetch("/speech-to-text", () => {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), `clip.${extension}`);
    form.append("model", "saaras:v4");
    form.append("mode", "codemix");
    form.append("language_code", "unknown");
    form.append("keyterms", JSON.stringify(KEYTERMS));
    return { body: form };
  });
  const result = (await response.json()) as { transcript?: string; language_code?: string | null };
  return { transcript: result.transcript?.trim() ?? "", language: result.language_code ?? null };
}
