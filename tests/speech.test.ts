import { expect, it } from "vitest";
import { speechLanguage } from "@/lib/speech";
import { VOICES } from "@/server/sarvam/speak";

it("reads each script in its own language, even with English words mixed in", () => {
  expect(speechLanguage("UPI-ல ₹450 பதிவு செய்தேன்")).toBe("ta-IN");
  expect(speechLanguage("आपका खर्च ₹450 है")).toBe("hi-IN");
  expect(speechLanguage("Your tax is ₹1,92,400.")).toBe("en-IN");
  expect(speechLanguage("Unga selavu ₹450")).toBe("en-IN");
});

it("uses what was spoken to tell apart languages that share a script", () => {
  expect(speechLanguage("तुमचा खर्च ₹450 आहे", "mr-IN")).toBe("mr-IN");
  expect(speechLanguage("तपाईंको खर्च ₹450", "ne-IN")).toBeNull();
  expect(speechLanguage("আপোনাৰ খৰচ", "as-IN")).toBeNull();
});

it("has no voice for scripts Bulbul does not read", () => {
  expect(speechLanguage("آپ کا خرچ")).toBeNull();
  expect(speechLanguage("₹450")).toBeNull();
});

it("has a voice for every language it can choose", () => {
  for (const text of ["அ", "అ", "ಅ", "അ", "অ", "અ", "ਅ", "ଅ", "अ", "a"]) {
    expect(VOICES).toHaveProperty([speechLanguage(text)!]);
  }
});
