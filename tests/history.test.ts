import { describe, expect, it } from "vitest";
import type { Card } from "@/lib/cards";
import { pastTurns } from "@/server/agent/history";

const user = (text: string) => ({ role: "user" as const, text, cards: [] });
const reply = (text: string, cards: Card[] = []) => ({ role: "assistant" as const, text, cards });
const pitch = (alarm: string | null): Card => ({
  type: "pitch",
  pitch: { title: "Ask these", signs: [{ finding: "Returns were promised.", question: "Is it in writing?", sure: 90 }], alarm, footer: "Take your time.", language: "en-IN" },
});

describe("earlier turns", () => {
  it("keeps the answer to a sales call check, which is only a card", () => {
    expect(pastTurns([user("They promised 12%"), reply("", [pitch(null)])])).toEqual([
      { role: "user", content: "They promised 12%" },
      { role: "assistant", content: "Ask these\nReturns were promised.\nIs it in writing?\nTake your time." },
    ]);
    expect(pastTurns([user("They want my OTP"), reply("", [pitch("Hang up.")])])[1].content).toBe("Hang up.");
  });
  it("says something was done when only an entry card came back", () => {
    expect(pastTurns([user("lunch 450"), reply("", [{ type: "entries", title: "added", entries: [] }])])[1].content).toMatch(/Done/);
  });
  it("leaves out messages that never got a reply", () => {
    expect(pastTurns([user("lunch 450"), user("petrol 2000"), reply("Saved."), user("tea 30")]).map((m) => m.content)).toEqual(["petrol 2000", "Saved."]);
  });
});
