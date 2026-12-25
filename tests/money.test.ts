import { describe, expect, it } from "vitest";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";

const rupees = (n: number) => BigInt(Math.round(n * 100));

describe("parseAmount", () => {
  it.each<[string, number]>([
    // digits and symbols
    ["450", 450],
    ["₹450", 450],
    ["Rs. 450", 450],
    ["rs450/-", 450],
    ["2,000 rupees", 2000],
    ["1,50,000", 150000],
    ["150,000", 150000],
    ["12,34,567.50", 1234567.5],
    ["99.99", 99.99],
    ["0.1", 0.1],
    // units
    ["1.5L", 150000],
    ["1.5 lakh", 150000],
    ["2k", 2000],
    ["2.75 cr", 27500000],
    ["2 crore 50 lakh", 25000000],
    ["1 lakh 20 thousand 500", 120500],
    ["lakh", 100000],
    // English words
    ["four hundred fifty", 450],
    ["four hundred and fifty rupees", 450],
    ["twenty five thousand", 25000],
    ["twenty-five", 25],
    ["one hundred thousand", 100000],
    ["a lakh", 100000],
    ["half a lakh", 50000],
    ["two and a half lakh", 250000],
    ["2 and a half lakh", 250000],
    // Hindi, both scripts
    ["dedh lakh", 150000],
    ["डेढ़ लाख", 150000],
    ["dhai hazaar", 2500],
    ["ढाई हज़ार", 2500],
    ["dedh sau", 150],
    ["sadhe teen hazaar", 3500],
    ["साढ़े तीन हजार", 3500],
    ["sava lakh", 125000],
    ["sava sau", 125],
    ["paune do lakh", 175000],
    ["ek lakh bees hazaar", 120000],
    ["paanch sau rupaye", 500],
    // Tamil, both scripts
    ["ஐநூறு ரூபாய்", 500],
    ["இரண்டாயிரம்", 2000],
    ["இரண்டாயிரத்து ஐநூறு", 2500],
    ["ஒன்றரை லட்சம்", 150000],
    ["onnarai latcham", 150000],
    ["aayiram rubai", 1000],
    // native digits
    ["४५०", 450],
    ["௪௫௦", 450],
    // paise
    ["10 rupees 50 paise", 10.5],
    ["50 paise", 0.5],
  ])("%s", (input, expected) => {
    expect(parseAmount(input)).toEqual({ ok: true, paise: rupees(expected) });
  });

  it.each([
    "",
    "rupees",
    "some money",
    "0",
    "-450",
    "₹ -450",
    "450 2000", // two amounts, not one
    "five six",
    "2 dedh lakh",
    "half half lakh",
    "1,5",
    "1.2.3",
    "sadhe",
    "5 thousand 2 lakh", // wrong order
    "1.005", // fraction of a paisa
    "10 rupees 150 paise",
    "5000 crore",
    "450 dollars",
  ])("rejects %j", (input) => {
    expect(parseAmount(input).ok).toBe(false);
  });

  it("stays exact where floats would drift", () => {
    expect(parseAmount("1.15")).toEqual({ ok: true, paise: 115n });
    expect(parseAmount("0.29 crore")).toEqual({ ok: true, paise: 290000000n });
  });
});

describe("formatINR", () => {
  it.each<[bigint, string]>([
    [0n, "₹0"],
    [5n, "₹0.05"],
    [45000n, "₹450"],
    [100000n, "₹1,000"],
    [10000000n, "₹1,00,000"],
    [123456700n, "₹12,34,567"],
    [123456750n, "₹12,34,567.50"],
    [-250000n, "-₹2,500"],
    [100000000000n, "₹1,00,00,00,000"],
  ])("%s", (paise, text) => expect(formatINR(paise)).toBe(text));
});
