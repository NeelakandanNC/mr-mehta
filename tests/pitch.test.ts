import { beforeEach, expect, it, vi } from "vitest";
import { checkPitch } from "@/server/pitch";
import { SarvamError } from "@/server/sarvam/client";
import { decide } from "@/server/sarvam/decide";
import { translateLines } from "@/server/sarvam/translate";

vi.mock("@/server/sarvam/decide");
vi.mock("@/server/sarvam/translate");

const prism = (chances: Record<string, number>) =>
  vi.mocked(decide).mockImplementation(async (_s, questions) =>
    Object.fromEntries(Object.keys(questions).map((id) => [id, { type: "noul", noul: chances[id] ?? 0.1 }])),
  );
beforeEach(() => {
  vi.mocked(translateLines).mockReset();
});

it("shows only likely signs, surest first", async () => {
  prism({ promised: 0.8, locked: 0.95, rushed: 0.59 });
  const pitch = await checkPitch("They said 12% guaranteed for five years");
  expect(pitch.signs.map((s) => s.sure)).toEqual([95, 80]);
  expect(pitch).toMatchObject({ alarm: null, language: "en-IN" });
  expect(translateLines).not.toHaveBeenCalled();
});

it("warns first when they asked for an OTP, in the caller's language", async () => {
  prism({ secrets: 0.97, rushed: 0.9 });
  vi.mocked(translateLines).mockImplementation(async (lines) => lines.map((l) => `ta:${l}`));
  const pitch = await checkPitch("OTP கேட்டாங்க", "ta-IN");
  expect(pitch.alarm).toMatch(/^ta:This looks like a fraud/);
  expect(pitch.signs).toEqual([]);
  expect(pitch.language).toBe("ta-IN");
});

it("falls back to English when translation fails", async () => {
  prism({ locked: 0.9 });
  vi.mocked(translateLines).mockRejectedValue(new SarvamError("busy", 429));
  expect((await checkPitch("lock-in", "hi-IN")).language).toBe("en-IN");
});

it("does not doubt the rate on a plain bank deposit", async () => {
  prism({ promised: 0.9, no_risk: 0.9, locked: 0.9, bank_deposit: 0.9 });
  expect((await checkPitch("7% FD")).signs.map((s) => s.finding)).toEqual(["The money gets locked in."]);
});

it("keeps findings beside their questions after translating", async () => {
  prism({ locked: 0.9, rushed: 0.8 });
  vi.mocked(translateLines).mockImplementation(async (lines) => lines.map((l) => `hi:${l}`));
  expect((await checkPitch("x", "hi-IN")).signs).toEqual([
    { finding: "hi:The money gets locked in.", question: "hi:If this is stopped after one year, how many rupees come back?", sure: 90 },
    { finding: "hi:There is a push to decide quickly.", question: "hi:Please email the full document, so there is a week to read it.", sure: 80 },
  ]);
});
