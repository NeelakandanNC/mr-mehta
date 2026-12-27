import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { debtPlans, debts, goals, transactions } from "@/db/schema";
import type { PlanView } from "@/lib/cards";
import { addDays, addMonths, isRealDate, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";
import { goalMonthly, monthsUntil, payTogether, payUsual, type Loan, type Order } from "@/lib/money/plan";
import { formatRate, parseRateBps } from "@/lib/money/units";
import { InputError } from "./transactions";

const MAX_EACH = 20;

export type GoalInput = { name: string; target?: string; saved?: string; due?: string; in_months?: number };
export type DebtInput = { name: string; balance?: string; rate?: string; monthly?: string };

const need = (what: string) => new InputError(`Missing: ${what}. Ask the user for it.`);
const isZero = (input: string) => /^[₹\s]*0+(\.0+)?\s*%?$/.test(input);

function amountOf(input: string): bigint {
  if (isZero(input)) return 0n;
  const parsed = parseAmount(input);
  if (!parsed.ok) throw new InputError(parsed.error);
  return parsed.paise;
}
function nameOf(input: string): string {
  const name = input.trim().slice(0, 60);
  if (!name) throw need("a name");
  return name;
}

/** Adds a goal, or changes the one with the same name. */
export async function saveGoal(userId: string, input: GoalInput, today = todayIST()): Promise<void> {
  const name = nameOf(input.name);
  await getDb().transaction(async (tx) => {
    const mine = await tx.select().from(goals).where(eq(goals.userId, userId)).for("update");
    const old = mine.find((g) => g.name.toLowerCase() === name.toLowerCase());
    if (!old && mine.length >= MAX_EACH) throw new InputError("That is the most goals a book can hold. Remove one first.");

    const targetPaise = input.target ? amountOf(input.target) : old?.targetPaise;
    if (!targetPaise) throw need("how much the goal costs");
    if (input.in_months !== undefined && (!Number.isInteger(input.in_months) || input.in_months < 1 || input.in_months > 600)) {
      throw new InputError("Use between 1 and 600 months.");
    }
    const given = input.due ?? (input.in_months ? addMonths(today, input.in_months) : undefined);
    if (given && (!isRealDate(given) || given <= today)) throw new InputError("The goal date must be a real date after today.");
    const dueOn = given ?? old?.dueOn;
    if (!dueOn) throw need("by when they want it");
    const savedPaise = input.saved === undefined ? (old?.savedPaise ?? 0n) : amountOf(input.saved);

    if (old) await tx.update(goals).set({ name, targetPaise, savedPaise, dueOn }).where(eq(goals.id, old.id));
    else await tx.insert(goals).values({ userId, name, targetPaise, savedPaise, dueOn });
  });
}

/** Adds a loan or card balance, or changes the one with the same name. */
export async function saveDebt(userId: string, input: DebtInput): Promise<void> {
  const name = nameOf(input.name);
  await getDb().transaction(async (tx) => {
    const mine = await tx.select().from(debts).where(eq(debts.userId, userId)).for("update");
    const old = mine.find((d) => d.name.toLowerCase() === name.toLowerCase());
    if (!old && mine.length >= MAX_EACH) throw new InputError("That is the most loans a book can hold. Remove one first.");

    const balancePaise = input.balance === undefined ? old?.balancePaise : amountOf(input.balance);
    if (balancePaise === undefined || (!old && balancePaise === 0n)) throw need("how much is still owed");
    // Credit cards charge far more than deposits pay.
    const rateBps = input.rate === undefined ? old?.rateBps : isZero(input.rate) ? 0 : parseRateBps(input.rate, 6000);
    if (rateBps === undefined) throw need("the yearly interest rate");
    if (rateBps === null) throw new InputError(`"${input.rate}" is not a yearly rate between 0 and 60%.`);
    const monthlyPaise = input.monthly === undefined ? old?.monthlyPaise : amountOf(input.monthly);
    if (!monthlyPaise) throw need("how much is paid each month");

    if (old) await tx.update(debts).set({ name, balancePaise, rateBps, monthlyPaise }).where(eq(debts.id, old.id));
    else await tx.insert(debts).values({ userId, name, balancePaise, rateBps, monthlyPaise });
  });
}

export async function saveDebtPlan(userId: string, input: { extra?: string; order?: Order }): Promise<void> {
  const values = {
    ...(input.extra !== undefined && { extraPaise: amountOf(input.extra) }),
    ...(input.order && { order: input.order }),
  };
  if (Object.keys(values).length === 0) return;
  await getDb().insert(debtPlans).values({ userId, ...values }).onConflictDoUpdate({ target: debtPlans.userId, set: values });
}

export async function removeFromPlan(userId: string, kind: "goal" | "debt", id: string): Promise<boolean> {
  const table = kind === "goal" ? goals : debts;
  const rows = await getDb().delete(table).where(and(eq(table.id, id), eq(table.userId, userId))).returning({ id: table.id });
  return rows.length === 1;
}

/** Average left over after spending, across the last three full months that had income. */
async function monthlySpare(userId: string, today: string): Promise<{ spare: bigint; months: number } | null> {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
  const rows = await getDb()
    .select({
      earned: sql<string>`coalesce(sum(${transactions.amountPaise}) filter (where ${transactions.kind} = 'income'), 0)`,
      spent: sql<string>`coalesce(sum(${transactions.amountPaise}) filter (where ${transactions.kind} = 'expense'), 0)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.kind, ["income", "expense"]),
        isNull(transactions.deletedAt),
        gte(transactions.occurredOn, addMonths(thisMonth, -3)),
        lte(transactions.occurredOn, addDays(thisMonth, -1)),
      ),
    )
    .groupBy(month);
  const full = rows.filter((r) => BigInt(r.earned) > 0n);
  if (full.length === 0) return null;
  const left = full.reduce((sum, r) => sum + BigInt(r.earned) - BigInt(r.spent), 0n);
  // Whole rupees, because it is an average.
  return { spare: (left / BigInt(full.length) / 100n) * 100n, months: full.length };
}

/** Estimates are shown in whole rupees. */
const about = (paise: bigint) => formatINR(((paise + 50n) / 100n) * 100n);

const monthName = (date: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const longDate = (date: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
function duration(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const part = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
  return [part(years, "year"), part(rest, "month")].filter(Boolean).join(" ") || "0 months";
}

export async function getPlan(userId: string, today = todayIST()): Promise<PlanView> {
  const db = getDb();
  const [goalRows, debtRows, [chosen], money] = await Promise.all([
    db.select().from(goals).where(eq(goals.userId, userId)).orderBy(asc(goals.dueOn), asc(goals.createdAt)),
    db.select().from(debts).where(eq(debts.userId, userId)).orderBy(asc(debts.createdAt)),
    db.select().from(debtPlans).where(eq(debtPlans.userId, userId)),
    monthlySpare(userId, today),
  ]);
  const order = chosen?.order ?? "highest_rate";
  const extra = chosen?.extraPaise ?? 0n;

  let needed = 0n;
  const goalViews = goalRows.map((g) => {
    const reached = g.savedPaise >= g.targetPaise;
    const late = !reached && g.dueOn <= today;
    const monthly = goalMonthly(g.targetPaise, g.savedPaise, monthsUntil(today, g.dueOn));
    needed += monthly;
    return {
      id: g.id,
      name: g.name,
      target: formatINR(g.targetPaise),
      saved: formatINR(g.savedPaise),
      left: formatINR(reached ? 0n : g.targetPaise - g.savedPaise),
      progress: reached ? 100 : Number((g.savedPaise * 100n) / g.targetPaise),
      due: longDate(g.dueOn),
      dueOn: g.dueOn,
      monthly: formatINR(monthly),
      reached,
      late,
    };
  });

  const loans: Loan[] = debtRows.map((d) => ({ id: d.id, balance: d.balancePaise, rateBps: d.rateBps, monthly: d.monthlyPaise }));
  const owed = loans.reduce((sum, l) => sum + l.balance, 0n);
  const usual = payUsual(loans);
  const together = owed > 0n ? payTogether(loans, extra, order) : null;
  if (owed > 0n) needed += extra;
  const saves = usual && together ? usual.interest - together.interest : 0n;
  const sooner = usual && together ? usual.months - together.months : 0;

  return {
    goals: goalViews,
    debts: debtRows.map((d) => ({
      id: d.id,
      name: d.name,
      balance: formatINR(d.balancePaise),
      rate: formatRate(d.rateBps),
      monthly: formatINR(d.monthlyPaise),
      interestNow: about((d.balancePaise * BigInt(d.rateBps) + 60_000n) / 120_000n),
      clearBy: d.balancePaise > 0n && together ? monthName(addMonths(today, together.endsIn[d.id])) : null,
      cleared: d.balancePaise === 0n,
    })),
    owed: formatINR(owed),
    order,
    extra: formatINR(extra),
    payoff: together && {
      by: monthName(addMonths(today, together.months)),
      months: duration(together.months),
      interest: about(together.interest),
      saves: saves > 0n ? about(saves) : null,
      sooner: sooner > 0 ? duration(sooner) : null,
    },
    problem:
      owed > 0n && !together
        ? "These payments don't cover the interest, so what you owe keeps growing. Try adding an extra amount each month."
        : null,
    needed: formatINR(needed),
    budget: money && {
      spare: formatINR(money.spare),
      months: money.months,
      short: needed > money.spare ? formatINR(needed - money.spare) : null,
    },
  };
}
