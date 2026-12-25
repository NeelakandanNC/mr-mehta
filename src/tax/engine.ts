import { RULES, type AgeBand, type RuleName, type Slab } from "./rules/ty2026-27";

/**
 * Income tax for a resident individual, Tax Year 2026-27. Pure functions on
 * integer paise. Losses are negative gains.
 */
export type TaxInput = {
  age: AgeBand;
  salary: bigint;
  /** Freelance and any other income taxed at slab rates. */
  other: bigint;
  interest: bigint;
  dividend: bigint;
  /** Rent received for the year, before the 30% deduction. */
  rent: bigint;
  equityShort: bigint;
  equityLong: bigint;
  /** Other assets held long enough, such as listed bonds. */
  otherLong: bigint;
  /** Debt funds and unlisted bonds, always taxed at slab rates. */
  slabGains: bigint;
  tds: bigint;
  hraExempt: bigint;
  professionalTax: bigint;
  section123: bigint;
  nps: bigint;
  healthSelf: bigint;
  healthParents: bigint;
  parentsSenior: boolean;
  homeLoanInterest: bigint;
};

export const NO_INCOME: TaxInput = {
  age: "under_60",
  salary: 0n,
  other: 0n,
  interest: 0n,
  dividend: 0n,
  rent: 0n,
  equityShort: 0n,
  equityLong: 0n,
  otherLong: 0n,
  slabGains: 0n,
  tds: 0n,
  hraExempt: 0n,
  professionalTax: 0n,
  section123: 0n,
  nps: 0n,
  healthSelf: 0n,
  healthParents: 0n,
  parentsSenior: false,
  homeLoanInterest: 0n,
};

export type Regime = "new" | "old";

export type TaxResult = {
  regime: Regime;
  standardDeduction: bigint;
  deductions: bigint;
  taxableIncome: bigint;
  /** On slab income plus gains, before rebate. */
  incomeTax: bigint;
  gainsTax: bigint;
  rebate: bigint;
  surcharge: bigint;
  cess: bigint;
  /** Rounded to the rupee. */
  total: bigint;
  /** Still to pay after TDS. Negative means a refund. */
  balance: bigint;
  unusedShortLoss: bigint;
  unusedLongLoss: bigint;
  rules: RuleName[];
};

export class UnsupportedIncomeError extends Error {}

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const floor0 = (a: bigint) => (a > 0n ? a : 0n);
const pct = (amount: bigint, bps: bigint) => (amount * bps) / 10000n;

function slabTax(income: bigint, slabs: Slab[]): bigint {
  let tax = 0n;
  let from = 0n;
  for (const [upTo, bps] of slabs) {
    const top = upTo === null ? income : min(income, upTo);
    if (top > from) tax += pct(top - from, bps);
    if (upTo === null || income <= upTo) break;
    from = upTo;
  }
  return tax;
}

type Buckets = { slab: bigint; equityShort: bigint; equityLong: bigint; otherLong: bigint };

/** Tax before rebate, using any unused exemption limit against gains. */
function taxOn(b: Buckets, slabs: Slab[]) {
  let unused = floor0(slabs[0][0]! - b.slab);
  const afterUnused = (gain: bigint) => {
    const used = min(unused, gain);
    unused -= used;
    return gain - used;
  };
  const onSlab = slabTax(b.slab, slabs);
  const short = pct(afterUnused(b.equityShort), RULES.equityShort.value);
  const otherLong = pct(afterUnused(b.otherLong), RULES.otherLong.value);
  const long = pct(
    floor0(afterUnused(b.equityLong) - RULES.equityLong.value.exempt),
    RULES.equityLong.value.bps,
  );
  return { onSlab, short, long, otherLong, all: onSlab + short + long + otherLong };
}

/** Sets off losses the way section 108 allows, using the highest-taxed gain first. */
function netGains(input: TaxInput) {
  let { slabGains, equityShort, equityLong, otherLong } = input;
  let shortLoss = floor0(-slabGains) + floor0(-equityShort);
  let longLoss = floor0(-equityLong) + floor0(-otherLong);
  [slabGains, equityShort, equityLong, otherLong] = [slabGains, equityShort, equityLong, otherLong].map(floor0);
  const absorb = (gain: bigint, kind: "short" | "long") => {
    const loss = kind === "short" ? shortLoss : longLoss;
    const used = min(gain, loss);
    if (kind === "short") shortLoss -= used;
    else longLoss -= used;
    return gain - used;
  };
  otherLong = absorb(otherLong, "long");
  equityLong = absorb(equityLong, "long");
  equityShort = absorb(equityShort, "short");
  slabGains = absorb(slabGains, "short");
  otherLong = absorb(otherLong, "short");
  equityLong = absorb(equityLong, "short");
  return { slabGains, equityShort, equityLong, otherLong, shortLoss, longLoss };
}

function rebateFor(regime: Regime, total: bigint, tax: ReturnType<typeof taxOn>): bigint {
  if (regime === "old") {
    const { incomeLimit, max } = RULES.oldRebate.value;
    return total <= incomeLimit ? min(tax.all - tax.long, max) : 0n;
  }
  const { incomeLimit, max } = RULES.newRebate.value;
  // Section 156(3): never more than the tax at slab rates, so gains get no rebate.
  if (total <= incomeLimit) return min(tax.onSlab, max);
  return min(floor0(tax.all - (total - incomeLimit)), tax.onSlab);
}

/** Brings total income down to a limit, taking from slab income first. */
function reduceTo(b: Buckets, limit: bigint): Buckets {
  let excess = b.slab + b.equityShort + b.equityLong + b.otherLong - limit;
  const take = (amount: bigint) => {
    const used = min(amount, excess);
    excess -= used;
    return amount - used;
  };
  return {
    slab: take(b.slab),
    equityLong: take(b.equityLong),
    otherLong: take(b.otherLong),
    equityShort: take(b.equityShort),
  };
}

function surchargeFor(b: Buckets, total: bigint, slabs: Slab[], tax: bigint): bigint {
  const { bands } = RULES.surcharge.value;
  const index = bands.findLastIndex(([limit]) => total > limit);
  if (index < 0) return 0n;
  const [limit, bps] = bands[index];
  const atLimit = taxOn(reduceTo(b, limit), slabs).all;
  const before = index > 0 ? pct(atLimit, bands[index - 1][1]) : 0n;
  const ceiling = atLimit + before + (total - limit);
  return min(pct(tax, bps), floor0(ceiling - tax));
}

export function computeTax(input: TaxInput, regime: Regime): TaxResult {
  const old = regime === "old";
  const senior = input.age !== "under_60";
  const rules: RuleName[] = [old ? "oldSlabs" : "newSlabs"];
  const uses = (rule: RuleName, amount: bigint) => {
    if (amount !== 0n) rules.push(rule);
    return amount;
  };

  const salary = floor0(input.salary - (old ? input.hraExempt + input.professionalTax : 0n));
  const standardDeduction = uses("standardDeduction", min(salary, RULES.standardDeduction.value[regime]));
  const house = RULES.houseProperty.value;
  const homeInterest = old ? min(input.homeLoanInterest, house.ownHomeInterest) : 0n;
  const rent = input.rent - pct(input.rent, house.repairsBps);
  if (input.rent > 0n || homeInterest > 0n) rules.push("houseProperty");

  const gains = netGains(input);
  uses("slabGains", gains.slabGains);
  const net =
    salary - standardDeduction + rent - homeInterest +
    input.other + input.interest + input.dividend + gains.slabGains;
  const gross = floor0(net);
  if (net < 0n) {
    // Section 109: a home loan loss left over may also reduce capital gains.
    let loss = -net;
    for (const kind of ["equityShort", "otherLong", "equityLong"] as const) {
      const used = min(gains[kind], loss);
      gains[kind] -= used;
      loss -= used;
    }
  }

  let deductions = 0n;
  if (old) {
    const health = RULES.health.value;
    const claims =
      uses("investments", min(input.section123, RULES.investments.value)) +
      uses("nps", min(input.nps, RULES.nps.value)) +
      uses(
        "health",
        min(input.healthSelf, senior ? health.senior : health.normal) +
          min(input.healthParents, input.parentsSenior ? health.senior : health.normal),
      ) +
      uses("seniorInterest", senior ? min(input.interest, RULES.seniorInterest.value) : 0n);
    // Deductions cannot be taken from gains that have their own rate.
    deductions = min(claims, gross);
  }

  const buckets: Buckets = { ...gains, slab: gross - deductions };
  const taxableIncome = buckets.slab + buckets.equityShort + buckets.equityLong + buckets.otherLong;
  if (taxableIncome > RULES.surcharge.value.max) {
    throw new UnsupportedIncomeError(
      "Taxable income above ₹2 crore has extra surcharge rules that this calculator does not cover.",
    );
  }
  uses("equityShort", buckets.equityShort);
  uses("equityLong", buckets.equityLong);
  uses("otherLong", buckets.otherLong);

  const slabs = old ? RULES.oldSlabs.value[input.age] : RULES.newSlabs.value;
  const tax = taxOn(buckets, slabs);
  const rebate = uses(old ? "oldRebate" : "newRebate", rebateFor(regime, taxableIncome, tax));
  const afterRebate = tax.all - rebate;
  const surcharge = uses("surcharge", surchargeFor(buckets, taxableIncome, slabs, afterRebate));
  const cess = uses("cess", pct(afterRebate + surcharge, RULES.cess.value));
  const total = ((afterRebate + surcharge + cess + 50n) / 100n) * 100n;

  return {
    regime,
    standardDeduction,
    deductions,
    taxableIncome,
    incomeTax: tax.all,
    gainsTax: tax.all - tax.onSlab,
    rebate,
    surcharge,
    cess,
    total,
    balance: total - input.tds,
    unusedShortLoss: gains.shortLoss,
    unusedLongLoss: gains.longLoss,
    rules,
  };
}

export function compareRegimes(input: TaxInput) {
  const result = { new: computeTax(input, "new"), old: computeTax(input, "old") };
  const gap = result.old.total - result.new.total;
  return {
    ...result,
    better: gap === 0n ? ("same" as const) : gap > 0n ? ("new" as const) : ("old" as const),
    difference: gap < 0n ? -gap : gap,
  };
}
