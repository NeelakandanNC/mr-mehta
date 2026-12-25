/**
 * Turns an amount as a person says or writes it into integer paise.
 *
 * Works on exact scaled integers, never floats. It is strict: any word it does
 * not know, or any order that does not make sense, is an error rather than a
 * guess, because a wrong amount is worse than a follow-up question.
 */

export type AmountResult =
  | { ok: true; paise: bigint }
  | { ok: false; error: string };

/** Fixed-point scale for intermediate values (9 decimal places). */
const ONE = 1_000_000_000n;
const HALF = ONE / 2n;
const QUARTER = ONE / 4n;

/** ₹1,000 crore. Anything above this is almost certainly a mishearing. */
const MAX_PAISE = 1_000n * 10_000_000n * 100n;

const HUNDRED = 100n;
const THOUSAND = 1_000n;
const LAKH = 100_000n;
const MILLION = 1_000_000n;
const CRORE = 10_000_000n;

function table<T>(rows: [T, string][]): Map<string, T> {
  const map = new Map<string, T>();
  for (const [value, words] of rows) {
    for (const word of words.split(" ")) map.set(word.normalize("NFC"), value);
  }
  return map;
}

const MULTIPLIERS = table<bigint>([
  [HUNDRED, "hundred hundreds sau so सौ nooru நூறு நூற்று"],
  [
    THOUSAND,
    "k thousand thousands hazaar hazar hajar हज़ार हजार aayiram ayiram ஆயிரம் ஆயிரத்து",
  ],
  [LAKH, "l lakh lakhs lac lacs लाख laksham latcham லட்சம் லட்சத்து இலட்சம்"],
  [MILLION, "million mn"],
  [CRORE, "cr crore crores karod करोड़ करोड kodi கோடி"],
]);

const NUMBERS = table<bigint>([
  [1n, "one ek एक onnu ondru ஒன்று ஒன்னு ஒரு oru"],
  [2n, "two do दो rendu irandu இரண்டு ரெண்டு"],
  [3n, "three teen तीन moonu moondru மூன்று மூணு"],
  [4n, "four char chaar चार naalu naangu நான்கு நாலு"],
  [5n, "five paanch panch पांच पाँच anju aindhu ஐந்து அஞ்சு"],
  [6n, "six chhe chheh छह छः aaru ஆறு"],
  [7n, "seven saat सात ezhu ஏழு"],
  [8n, "eight aath आठ ettu எட்டு"],
  [9n, "nine nau नौ onbadhu ஒன்பது"],
  [10n, "ten das दस pathu பத்து"],
  [11n, "eleven gyarah ग्यारह"],
  [12n, "twelve barah बारह"],
  [13n, "thirteen terah तेरह"],
  [14n, "fourteen chaudah चौदह"],
  [15n, "fifteen pandrah पंद्रह पन्द्रह"],
  [16n, "sixteen solah सोलह"],
  [17n, "seventeen satrah सत्रह"],
  [18n, "eighteen atharah अठारह"],
  [19n, "nineteen unnis उन्नीस"],
  [20n, "twenty bees बीस iruvadhu இருபது"],
  [25n, "pachees pachchis पच्चीस"],
  [30n, "thirty tees तीस muppadhu முப்பது"],
  [40n, "forty chalis chaalis चालीस naapadhu நாற்பது"],
  [50n, "fifty pachas pachaas पचास aimbadhu ஐம்பது அம்பது"],
  [60n, "sixty saath साठ arubadhu அறுபது"],
  [70n, "seventy sattar सत्तर ezhubadhu எழுபது"],
  [75n, "pachhattar पचहत्तर"],
  [80n, "eighty assi अस्सी enbadhu எண்பது"],
  [90n, "ninety nabbe नब्बे thonnooru தொண்ணூறு"],
  // Tamil fuses these into one word.
  [200n, "irunooru இருநூறு இருநூற்று"],
  [300n, "munnooru முந்நூறு முன்னூறு"],
  [400n, "naanooru நானூறு"],
  [500n, "ainooru ஐநூறு ஐந்நூறு"],
  [600n, "arunooru அறுநூறு"],
  [700n, "ezhunooru எழுநூறு"],
  [800n, "ennooru எண்ணூறு"],
  [900n, "thollaayiram தொள்ளாயிரம்"],
  [2000n, "rendaayiram irandaayiram இரண்டாயிரம் இரண்டாயிரத்து ரெண்டாயிரம்"],
  [3000n, "moovaayiram மூவாயிரம் மூவாயிரத்து"],
  [4000n, "naalaayiram நாலாயிரம் நான்காயிரம்"],
  [5000n, "aiyaayiram ஐயாயிரம் ஐயாயிரத்து"],
  [6000n, "aaraayiram ஆறாயிரம்"],
  [7000n, "ezhaayiram ஏழாயிரம்"],
  [8000n, "ettaayiram எட்டாயிரம்"],
  [9000n, "onbadhaayiram ஒன்பதாயிரம்"],
  [10000n, "pathaayiram பத்தாயிரம்"],
]);

/** Complete fractional values: "dedh lakh" is 1.5 lakh. */
const FRACTIONS = table<bigint>([
  [HALF, "half aadha adha आधा arai அரை"],
  [ONE + HALF, "dedh derh डेढ़ डेढ onnarai ஒன்றரை ஒன்னரை"],
  [2n * ONE + HALF, "dhai dhaai adhai ढाई अढ़ाई rendarai irandarai இரண்டரை ரெண்டரை"],
]);

/** Offsets applied to the number that follows: "sadhe teen" is 3.5. */
const OFFSETS = table<bigint>([
  [HALF, "sadhe saadhe साढ़े साढे"],
  [QUARTER, "sava sawa savaa सवा"],
  [-QUARTER, "paune pauna पौने पौन"],
]);

const RUPEE_WORDS = new Set(
  "₹ rs inr rupee rupees rupaye rupaya rupay रुपये रुपए रुपया रुपय रु roobai rubai ரூபாய் ரூபா ரூ"
    .split(" ")
    .map((w) => w.normalize("NFC")),
);
const PAISE_WORDS = new Set(
  "paise paisa पैसे पैसा paisaa பைசா".split(" ").map((w) => w.normalize("NFC")),
);
const FILLER = new Set(["and", "a", "an", "only", "aur", "और"]);

/** Zero code points of the Indian digit blocks. */
const DIGIT_ZEROS = [
  0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660,
  0x06f0,
];

function toAsciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const code = ch.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? ch : String(code - zero);
  });
}

const fail = (error: string): AmountResult => ({ ok: false, error });

function decimalToScaled(token: string): bigint | null {
  let plain = token;
  if (token.includes(",")) {
    // 1,50,000 and 150,000 are fine. "1,5" is not a grouped number.
    if (!/^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(token)) return null;
    plain = token.replaceAll(",", "");
  }
  const match = /^(\d+)(?:\.(\d{1,9}))?$/.exec(plain);
  if (!match || match[1].length > 15) return null;
  return BigInt(match[1]) * ONE + BigInt((match[2] ?? "").padEnd(9, "0"));
}

/** Place value left open after a round number: 20 -> 10, 500 -> 100, 7 -> 1. */
function placeOf(value: bigint): bigint {
  let place = 1n;
  while (value % (place * 10n) === 0n) place *= 10n;
  return place;
}

/** Parses number words and digits into a scaled value. */
function parseNumber(tokens: string[]): bigint | string {
  let total = 0n;
  let current = 0n;
  let started = false; // a number is waiting in `current`
  let room: bigint | null = null; // the next number must be smaller than this
  let lastMultiplier: bigint | null = null;
  let offset: bigint | null = null;

  const add = (value: bigint, nextRoom: bigint): string | null => {
    if (offset !== null) {
      value += offset;
      offset = null;
    }
    if (room !== null && value >= room) return "The numbers don't fit together";
    current += value;
    room = nextRoom;
    started = true;
    return null;
  };

  for (const token of tokens) {
    let problem: string | null = null;
    const multiplier = MULTIPLIERS.get(token);
    const word = NUMBERS.get(token);
    const fraction = FRACTIONS.get(token);
    const nextOffset = OFFSETS.get(token);

    if (/^\d/.test(token)) {
      const value = decimalToScaled(token);
      if (value === null) return `"${token}" is not a number I can read`;
      problem = add(value, 0n);
    } else if (word !== undefined) {
      problem = add(word * ONE, placeOf(word) * ONE);
    } else if (fraction === HALF && started && current % ONE === 0n) {
      // "2 and a half lakh"
      current += HALF;
      room = 0n;
    } else if (fraction !== undefined) {
      problem = add(fraction, 0n);
    } else if (nextOffset !== undefined) {
      if (offset !== null || started) return "The numbers don't fit together";
      offset = nextOffset;
    } else if (multiplier !== undefined) {
      // "lakh" alone means one lakh; "sava lakh" means 1.25 lakh.
      if (!started) {
        problem = add(ONE, 0n);
        if (problem) return problem;
      }
      const value = current * multiplier;
      if (multiplier === HUNDRED) {
        current = value;
        room = HUNDRED * ONE;
      } else {
        if (lastMultiplier !== null && value >= lastMultiplier * ONE) {
          return "The numbers don't fit together";
        }
        total += value;
        current = 0n;
        started = false;
        room = multiplier * ONE;
        lastMultiplier = multiplier;
      }
    } else {
      return `I don't know the word "${token}" in an amount`;
    }
    if (problem) return problem;
  }

  if (offset !== null) return "The amount looks incomplete";
  return total + current;
}

function tokenize(input: string): string[] {
  return (
    toAsciiDigits(input)
      .normalize("NFC")
      .toLowerCase()
      .replaceAll("/-", " ")
      .replaceAll("₹", " ₹ ")
      // Split "1.5l", "rs450" and "ரூ500".
      .replace(/(\d)(?=[^\d.,\s])/gu, "$1 ")
      .replace(/([^\d.,\s])(?=\d)/gu, "$1 ")
      .split(/[\s-]+/)
      .map((t) => t.replace(/^[.,]+|[.,]+$/g, ""))
      .filter((t) => t !== "" && !FILLER.has(t))
  );
}

export function parseAmount(input: string): AmountResult {
  if (/(^|\s)-\s*[\d₹]/.test(input)) return fail("The amount can't be negative");

  const tokens = tokenize(input);
  if (tokens.length === 0) return fail("The amount is missing");

  let rupeeTokens = tokens;
  let paiseTokens: string[] = [];

  if (PAISE_WORDS.has(tokens[tokens.length - 1])) {
    const body = tokens.slice(0, -1);
    const split = body.findLastIndex((t) => RUPEE_WORDS.has(t));
    rupeeTokens = body.slice(0, split + 1);
    paiseTokens = body.slice(split + 1);
    if (paiseTokens.length === 0) return fail("The amount looks incomplete");
  }

  // The currency word may lead or trail, but not sit between two numbers.
  while (rupeeTokens.length && RUPEE_WORDS.has(rupeeTokens[0])) {
    rupeeTokens = rupeeTokens.slice(1);
  }
  while (rupeeTokens.length && RUPEE_WORDS.has(rupeeTokens[rupeeTokens.length - 1])) {
    rupeeTokens = rupeeTokens.slice(0, -1);
  }
  if (rupeeTokens.length === 0 && paiseTokens.length === 0) {
    return fail("The amount is missing");
  }

  const rupees = rupeeTokens.length ? parseNumber(rupeeTokens) : 0n;
  if (typeof rupees === "string") return fail(rupees);
  const loosePaise = paiseTokens.length ? parseNumber(paiseTokens) : 0n;
  if (typeof loosePaise === "string") return fail(loosePaise);
  if (paiseTokens.length && loosePaise >= 100n * ONE) {
    return fail("Paise must be less than 100");
  }

  const scaledPaise = rupees * 100n + loosePaise;
  if (scaledPaise % ONE !== 0n) return fail("The amount has a fraction of a paisa");

  const paise = scaledPaise / ONE;
  if (paise <= 0n) return fail("The amount must be more than zero");
  if (paise > MAX_PAISE) return fail("The amount is too large. Please check it");
  return { ok: true, paise };
}
