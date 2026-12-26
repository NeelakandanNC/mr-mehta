import { expect, it } from "vitest";
import { wordsToSpeak } from "@/lib/speech";

const pitch = { title: "Ask first", alarm: null, language: "en-IN", footer: "Call back.", signs: [{ finding: "It is locked.", question: "How much comes back?", sure: 90 }] };

it("reads a sales call card aloud, and prefers the reply's own words", () => {
  expect(wordsToSpeak({ text: "", cards: [{ type: "pitch", pitch }] })).toBe("Ask first.\nIt is locked.\nHow much comes back?\nCall back.");
  expect(wordsToSpeak({ text: "Be careful.", cards: [{ type: "pitch", pitch }] })).toBe("Be careful.");
  expect(wordsToSpeak({ text: "", cards: [] })).toBe("");
});
