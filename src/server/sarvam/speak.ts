import "server-only";
import { sarvamFetch } from "./client";

/** One Bulbul v4 Flash voice for each language it speaks. */
export const VOICES: Record<string, string> = {
  "bn-IN": "roopa_bn_conversational",
  "en-IN": "simran_en_customer",
  "gu-IN": "pooja_gu_conversational",
  "hi-IN": "aparna_hi_customer",
  "kn-IN": "chaitra_kn_conversation",
  "ml-IN": "anagha_ml_companion",
  "mr-IN": "ishita_mr_conversational",
  "od-IN": "snigdha_or_customer",
  "pa-IN": "anand_pa_conversation",
  "ta-IN": "nila_ta_customer",
  "te-IN": "pooja_te_conversation",
};

/** MP3 audio, streamed as it is made so playback can start early. */
export async function speak(text: string, language: string): Promise<ReadableStream<Uint8Array>> {
  const response = await sarvamFetch("/text-to-speech/stream", () => ({
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 3500),
      model: "bulbul:v4-flash",
      language_code: language,
      speaker: VOICES[language],
      output_audio_codec: "mp3",
      // Reads ₹1,92,400 as an amount, not as digits.
      enable_preprocessing: true,
    }),
  }));
  return response.body!;
}
