import { describe, expect, it } from "vitest";
import { photoAnswer } from "@/server/sarvam/documents";

describe("reading a picture", () => {
  it("treats an answer padded with blanks as a picture with nothing in it", () => {
    const padded = `{"issuer": "No money records found in the image."${"\n  ".repeat(500)}`;
    expect(photoAnswer(padded, true).rows).toEqual([]);
  });
  it("does not save half a long list", () => {
    const half = '{"issuer":"Bank","rows":[{"date":"2026-12-01","name":"Shop","money_out":"₹450","money_in":""},{"date":"20';
    expect(() => photoAnswer(half, true)).toThrow(/too many entries/i);
  });
  it("reads a normal answer", () => {
    expect(photoAnswer('{"issuer":"Bank","rows":[{"name":"Shop","money_out":"₹450"}]}', false).rows[0]).toMatchObject({ name: "Shop", money_out: "₹450", money_in: "" });
  });
  it("asks for another try when the answer is broken", () => {
    expect(() => photoAnswer("sorry", false)).toThrow(/try again/i);
  });
});
