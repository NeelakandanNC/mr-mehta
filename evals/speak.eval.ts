/** Checks every chosen voice exists, by writing its audio and hearing it back with Saaras. */
import { describe, it } from "vitest";
import { speak, VOICES } from "@/server/sarvam/speak";
import { transcribe } from "@/server/sarvam/transcribe";

process.loadEnvFile(".env.local");

const LINES: Record<string, string> = {
  "bn-IN": "আপনার খরচ লেখা হয়েছে।", "en-IN": "Your tax is ₹1,92,400.", "gu-IN": "તમારો ખર્ચ નોંધાઈ ગયો છે.",
  "hi-IN": "आपका खर्च लिख लिया गया है।", "kn-IN": "ನಿಮ್ಮ ಖರ್ಚು ದಾಖಲಾಗಿದೆ.", "ml-IN": "നിങ്ങളുടെ ചെലവ് രേഖപ്പെടുത്തി.",
  "mr-IN": "तुमचा खर्च नोंदवला आहे.", "od-IN": "ଆପଣଙ୍କ ଖର୍ଚ୍ଚ ଲେଖାଗଲା।", "pa-IN": "ਤੁਹਾਡਾ ਖਰਚਾ ਲਿਖ ਲਿਆ ਗਿਆ ਹੈ।",
  "ta-IN": "உங்கள் செலவு பதிவு செய்யப்பட்டது.", "te-IN": "మీ ఖర్చు నమోదు చేయబడింది.",
};

describe.concurrent("voices", () => {
  it.for(Object.keys(VOICES))("%s", async (code, { expect }) => {
    const audio = await new Response(await speak(LINES[code], code)).arrayBuffer();
    const heard = await transcribe(new Blob([audio], { type: "audio/mpeg" }));
    console.log(code, heard.language, heard.transcript);
    expect(audio.byteLength).toBeGreaterThan(5000);
    expect(heard.language).toBe(code);
  });
});
