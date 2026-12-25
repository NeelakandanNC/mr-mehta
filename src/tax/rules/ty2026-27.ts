/**
 * Every figure the tax engine uses for Tax Year 2026-27, with where it was
 * checked. `verified` is true only when the figure was read in the Income-tax
 * Act, 2025 as amended by the Finance Act, 2026, on incometaxindia.gov.in
 * (25 Dec 2026). While a rule in use is unverified, the screen says so.
 */

export type Rule<T> = {
  value: T;
  section: string;
  title: string;
  sourceUrl: string;
  verified: boolean;
  note?: string;
};

const act = (page: string) => `https://www.incometaxindia.gov.in/w/${page}`;
const rs = (rupees: number) => BigInt(rupees) * 100n;

/** Upper limit of the band in paise (null = no limit) and rate in basis points. */
export type Slab = [upTo: bigint | null, bps: bigint];
export type AgeBand = "under_60" | "60_to_79" | "80_plus";

export const TAX_YEAR = { label: "2026-27", from: "2026-04-01", to: "2027-03-31" };

const OLD_RATES_NOTE =
  "Set by the Finance Act, 2026. The figures are from official pages about the year before; this year's schedule still has to be read.";
const SURCHARGE_FAQ = "https://www.incometaxindia.gov.in/w/what-is-surcharge-and-how-it-is-computed-";
const PORTAL = "https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1";

const oldSlabs = (exempt: number): Slab[] => [
  [rs(exempt), 0n],
  ...(exempt < 500000 ? ([[rs(500000), 500n]] as Slab[]) : []),
  [rs(1000000), 2000n],
  [null, 3000n],
];

export const RULES = {
  newSlabs: {
    value: [
      [rs(400000), 0n],
      [rs(800000), 500n],
      [rs(1200000), 1000n],
      [rs(1600000), 1500n],
      [rs(2000000), 2000n],
      [rs(2400000), 2500n],
      [null, 3000n],
    ] as Slab[],
    section: "202",
    title: "New regime rates",
    sourceUrl: act("section-202-78"),
    verified: true,
  },
  oldSlabs: {
    value: {
      under_60: oldSlabs(250000),
      "60_to_79": oldSlabs(300000),
      "80_plus": oldSlabs(500000),
    } as Record<AgeBand, Slab[]>,
    section: "Finance Act, 2026",
    title: "Old regime rates",
    sourceUrl: PORTAL,
    verified: false,
    note: OLD_RATES_NOTE,
  },
  newRebate: {
    value: { incomeLimit: rs(1200000), max: rs(60000) },
    section: "156(2)",
    title: "New regime rebate",
    sourceUrl: act("section-156-88"),
    verified: true,
  },
  oldRebate: {
    value: { incomeLimit: rs(500000), max: rs(12500) },
    section: "156(1)",
    title: "Old regime rebate",
    sourceUrl: act("section-156-88"),
    verified: true,
  },
  standardDeduction: {
    value: { new: rs(75000), old: rs(50000) },
    section: "19",
    title: "Standard deduction from salary",
    sourceUrl: act("section-19-206"),
    verified: true,
  },
  investments: {
    value: rs(150000),
    section: "123",
    title: "PF, insurance, ELSS and similar payments",
    sourceUrl: act("section-123-96"),
    verified: true,
  },
  nps: {
    value: rs(50000),
    section: "124(3)",
    title: "Own NPS contribution",
    sourceUrl: act("section-124-98"),
    verified: true,
  },
  health: {
    value: { normal: rs(25000), senior: rs(50000) },
    section: "126",
    title: "Health insurance premium",
    sourceUrl: act("section-126-96"),
    verified: true,
  },
  seniorInterest: {
    value: rs(50000),
    section: "153",
    title: "Deposit interest for people aged 60 and above",
    sourceUrl: act("section-153-90"),
    verified: true,
  },
  houseProperty: {
    value: { repairsBps: 3000n, ownHomeInterest: rs(200000) },
    section: "22",
    title: "House rent and home loan interest",
    sourceUrl: act("section-22-218"),
    verified: true,
  },
  equityShort: {
    value: 2000n,
    section: "196",
    title: "Short-term equity gains",
    sourceUrl: act("section-196-78"),
    verified: true,
  },
  equityLong: {
    value: { bps: 1250n, exempt: rs(125000) },
    section: "198",
    title: "Long-term equity gains",
    sourceUrl: act("section-198-78"),
    verified: true,
  },
  otherLong: {
    value: 1250n,
    section: "197",
    title: "Other long-term gains",
    sourceUrl: act("section-197-78"),
    verified: true,
  },
  slabGains: {
    value: null,
    section: "76",
    title: "Debt fund and unlisted bond gains",
    sourceUrl: act("section-76-106"),
    verified: true,
  },
  interestTds: {
    value: { normal: rs(50000), senior: rs(100000) },
    section: "393",
    title: "Tax deducted by the bank on interest",
    sourceUrl: act("section-393-6"),
    verified: true,
  },
  surcharge: {
    /** Income above the limit, and the rate on the whole tax. */
    value: { bands: [[rs(5000000), 1000n], [rs(10000000), 1500n]] as [bigint, bigint][], max: rs(20000000) },
    section: "Finance Act, 2026",
    title: "Surcharge above ₹50 lakh",
    sourceUrl: SURCHARGE_FAQ,
    verified: false,
    note: OLD_RATES_NOTE,
  },
  cess: {
    value: 400n,
    section: "Finance Act, 2026",
    title: "Health and education cess",
    sourceUrl: SURCHARGE_FAQ,
    verified: false,
    note: OLD_RATES_NOTE,
  },
} satisfies Record<string, Rule<unknown>>;

export type RuleName = keyof typeof RULES;
