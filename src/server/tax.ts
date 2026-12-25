import "server-only";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { taxProfiles, transactions } from "@/db/schema";
import type { Line, RegimeView, TaxView } from "@/lib/cards";
import { todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";
import { compareRegimes, NO_INCOME, UnsupportedIncomeError, type TaxInput, type TaxResult } from "@/tax/engine";
import { RULES, TAX_YEAR, type AgeBand } from "@/tax/rules/ty2026-27";
import { interestByPayer } from "./holdings";
import { InputError } from "./transactions";

/** Yearly amounts the user can tell us, and the engine field each one fills. */
export const TAX_DETAILS = {
  annual_salary: "salary",
  tds_paid: "tds",
  professional_tax: "professionalTax",
  hra_exempt: "hraExempt",
  section_123_investments: "section123",
  own_nps: "nps",
  health_insurance_self: "healthSelf",
  health_insurance_parents: "healthParents",
  home_loan_interest: "homeLoanInterest",
  short_term_equity_gain: "equityShort",
  long_term_equity_gain: "equityLong",
  other_long_term_gain: "otherLong",
  debt_fund_gain: "slabGains",
} as const satisfies Record<string, keyof TaxInput>;
export type TaxDetail = keyof typeof TAX_DETAILS;
const AGES: AgeBand[] = ["under_60", "60_to_79", "80_plus"];

async function profileOf(userId: string) {
  const [row] = await getDb().select().from(taxProfiles).where(eq(taxProfiles.userId, userId));
  return row ?? null;
}

export async function saveTaxDetails(
  userId: string,
  given: { details: Partial<Record<TaxDetail, string>>; age?: AgeBand; parentsSenior?: boolean },
): Promise<void> {
  const current = await profileOf(userId);
  const details = { ...current?.details };
  for (const [key, text] of Object.entries(given.details)) {
    if (!Object.hasOwn(TAX_DETAILS, key)) throw new InputError(`"${key}" is not a tax detail.`);
    if (/^[₹\s]*0+$/.test(text!)) {
      details[key] = "0";
      continue;
    }
    const parsed = parseAmount(text!);
    if (!parsed.ok) throw new InputError(`${key}: ${parsed.error}`);
    details[key] = parsed.paise.toString();
  }
  const values = {
    details,
    age: given.age ?? current?.age ?? null,
    parentsSenior: given.parentsSenior ?? current?.parentsSenior ?? false,
    updatedAt: new Date(),
  };
  await getDb()
    .insert(taxProfiles)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: taxProfiles.userId, set: values });
}

/** Turns the user's entries, holdings and stated details into a year's income. */
async function gather(userId: string, today: string) {
  const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
  const [profile, rows, payers] = await Promise.all([
    profileOf(userId),
    getDb()
      .select({ category: transactions.category, month, sum: sql<string>`sum(${transactions.amountPaise})` })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.kind, "income"),
          isNull(transactions.deletedAt),
          gte(transactions.occurredOn, TAX_YEAR.from),
          lte(transactions.occurredOn, TAX_YEAR.to),
        ),
      )
      .groupBy(transactions.category, month),
    interestByPayer(userId, TAX_YEAR.from, TAX_YEAR.to, today),
  ]);
  const recorded = (category: string) =>
    rows.filter((r) => (r.category ?? "other") === category).reduce((sum, r) => sum + BigInt(r.sum), 0n);

  const input: TaxInput = { ...NO_INCOME, parentsSenior: profile?.parentsSenior ?? false };
  const assumptions: string[] = [];
  const missing: string[] = [];
  const notes: string[] = [];

  if (AGES.includes(profile?.age as AgeBand)) input.age = profile!.age as AgeBand;
  else assumptions.push("You are under 60 and live in India");

  input.other = recorded("freelance") + recorded("other");
  input.dividend = recorded("dividend");
  input.rent = recorded("rent");
  const heldInterest = payers.reduce((sum, p) => sum + p.paise, 0n);
  input.interest = recorded("interest") + heldInterest;
  if (heldInterest > 0n && recorded("interest") > 0n) {
    assumptions.push("The interest you recorded is separate from your FD and bond interest");
  }
  if (recorded("freelance") > 0n) assumptions.push("All freelance income is profit, with no costs taken off");
  if (recorded("gift") > 0n) assumptions.push("Gifts are from relatives, so they are not taxed");

  for (const [key, field] of Object.entries(TAX_DETAILS)) {
    const value = profile?.details[key];
    if (value !== undefined) (input[field] as bigint) = BigInt(value);
  }
  if (profile?.details.annual_salary === undefined) {
    const salaries = rows.filter((r) => r.category === "salary").map((r) => BigInt(r.sum));
    if (salaries.length > 0) {
      // The lowest month, so that one bonus is not repeated all year.
      const usual = salaries.reduce((a, b) => (b < a ? b : a));
      const gap = BigInt(12 - salaries.length);
      input.salary = recorded("salary") + usual * gap;
      if (gap > 0n) {
        assumptions.push(
          `Salary is ${formatINR(usual)} in the ${gap} ${gap === 1n ? "month" : "months"} not recorded, before any TDS`,
        );
      }
    }
  }

  const has = (key: TaxDetail) => profile?.details[key] !== undefined;
  if (input.salary > 0n) {
    if (!has("annual_salary")) missing.push("Yearly salary before deductions, from your payslip");
    if (!has("tds_paid")) missing.push("Tax already deducted by your employer");
    if (!has("hra_exempt")) missing.push("HRA exemption, if you pay rent");
  }
  if (!has("section_123_investments")) missing.push("PF, insurance premiums, ELSS and similar payments");
  if (!has("health_insurance_self")) missing.push("Health insurance premium");

  const limit = RULES.interestTds.value[input.age === "under_60" ? "normal" : "senior"];
  for (const payer of payers) {
    if (payer.type === "fd" && payer.paise > limit) {
      notes.push(`${payer.name} is likely to deduct TDS, as your interest there passes ${formatINR(limit)} this year.`);
    }
  }
  return { input, assumptions, missing, notes };
}

function regimeView(r: TaxResult, tds: bigint): RegimeView {
  const minus = (value: bigint) => `-${formatINR(value)}`;
  const lines: (Line | false)[] = [
    r.standardDeduction > 0n && { label: "Standard deduction", amount: minus(r.standardDeduction) },
    r.deductions > 0n && { label: "Other deductions", amount: minus(r.deductions) },
    { label: "Taxable income", amount: formatINR(r.taxableIncome) },
    { label: "Tax before rebate", amount: formatINR(r.incomeTax) },
    r.rebate > 0n && { label: "Rebate", amount: minus(r.rebate) },
    r.surcharge > 0n && { label: "Surcharge", amount: formatINR(r.surcharge) },
    r.cess > 0n && { label: "Cess", amount: formatINR(r.cess) },
    tds > 0n && { label: "Already deducted", amount: minus(tds) },
    tds > 0n && {
      label: r.balance < 0n ? "Refund" : "Still to pay",
      amount: formatINR(r.balance < 0n ? -r.balance : r.balance),
    },
  ];
  return { total: formatINR(r.total), lines: lines.filter((l) => l !== false) };
}

/** Null when there is no income to work with. */
export async function getTax(userId: string, today = todayIST()): Promise<TaxView | null> {
  const { input, assumptions, missing, notes } = await gather(userId, today);
  const parts: [string, bigint][] = [
    ["Salary", input.salary],
    ["Freelance and other", input.other],
    ["Interest", input.interest],
    ["Dividends", input.dividend],
    ["Rent received", input.rent],
    ["Short-term equity gains", input.equityShort],
    ["Long-term equity gains", input.equityLong],
    ["Other gains", input.otherLong + input.slabGains],
  ];
  const income = parts.filter(([, v]) => v > 0n).map(([label, v]) => ({ label, amount: formatINR(v) }));
  if (income.length === 0) return null;

  let result;
  try {
    result = compareRegimes(input);
  } catch (error) {
    if (error instanceof UnsupportedIncomeError) throw new InputError(error.message);
    throw error;
  }

  let whatIf: string | null = null;
  if (result.better === "new") {
    const health = RULES.health.value[input.age === "under_60" ? "normal" : "senior"];
    const filled = compareRegimes({
      ...input,
      section123: RULES.investments.value,
      nps: RULES.nps.value,
      healthSelf: health,
    });
    const caps = `${formatINR(RULES.investments.value)} of section 123 payments, ${formatINR(RULES.nps.value)} of NPS and ${formatINR(health)} of health insurance`;
    whatIf =
      filled.better === "old"
        ? `The old regime would win, at ${formatINR(filled.old.total)}, if you used the full limits: ${caps}.`
        : `Even with ${caps}, the old regime would cost ${formatINR(filled.old.total)}.`;
  }

  if (result.new.unusedLongLoss + result.new.unusedShortLoss > 0n) {
    notes.push("Losses you could not use this year can be carried forward for 8 years.");
  }
  const used = [...new Set([...result.new.rules, ...result.old.rules])];
  return {
    taxYear: TAX_YEAR.label,
    income,
    new: regimeView(result.new, input.tds),
    old: regimeView(result.old, input.tds),
    better: result.better,
    difference: formatINR(result.difference),
    whatIf,
    notes,
    assumptions,
    missing,
    sources: used.map((name) => {
      const { title, section, sourceUrl: url, verified } = RULES[name];
      return { title, section, url, verified };
    }),
  };
}
