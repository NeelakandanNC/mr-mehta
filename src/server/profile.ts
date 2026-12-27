import "server-only";
import { randomInt } from "node:crypto";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { debts, goals, publicProfiles, transactions } from "@/db/schema";
import type { ProfileView } from "@/lib/cards";
import { addMonths, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { HOLDING_TYPES, loadHoldings, TYPE_LABEL } from "./holdings";
import { share } from "./spending";
import { InputError } from "./transactions";

/** Without letters and digits that look alike. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newSlug = () => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/** Turns the public page on, or changes it. The link stays the same until it is turned off. */
export async function saveProfile(userId: string, input: { name: string; showAmounts: boolean }): Promise<void> {
  const displayName = input.name.trim().slice(0, 40);
  if (!displayName) throw new InputError("Enter the name to show.");
  const values = { displayName, showAmounts: input.showAmounts };
  await getDb()
    .insert(publicProfiles)
    .values({ userId, slug: newSlug(), ...values })
    .onConflictDoUpdate({ target: publicProfiles.userId, set: values });
}

/** The old link stops working for good. Turning it on again makes a new one. */
export async function removeProfile(userId: string): Promise<void> {
  await getDb().delete(publicProfiles).where(eq(publicProfiles.userId, userId));
}

export async function ownProfile(userId: string, today = todayIST()) {
  const [row] = await getDb().select().from(publicProfiles).where(eq(publicProfiles.userId, userId));
  return row ? { slug: row.slug, view: await view(row, today) } : null;
}

export async function publicProfile(slug: string, today = todayIST()): Promise<ProfileView | null> {
  if (!/^[a-z0-9]{12}$/.test(slug)) return null;
  const [row] = await getDb().select().from(publicProfiles).where(eq(publicProfiles.slug, slug));
  return row ? view(row, today) : null;
}

/** Splurges, for the "invested instead" achievement. */
const FUN = ["shopping", "entertainment", "travel"];

async function view(row: typeof publicProfiles.$inferSelect, today: string): Promise<ProfileView> {
  const { userId, showAmounts } = row;
  const yearAgo = addMonths(today, -12);
  const halfYearAgo = addMonths(today, -6);
  const sum = (where: ReturnType<typeof sql>) => sql<string>`coalesce(sum(${transactions.amountPaise}) filter (where ${where}), 0)`;
  const db = getDb();
  const [held, [money], reachedGoals, clearedLoans] = await Promise.all([
    loadHoldings(userId, today),
    db
      .select({
        fun: sum(sql`${transactions.kind} = 'expense' and ${inArray(transactions.category, FUN)}`),
        earned: sum(sql`${transactions.kind} = 'income' and ${transactions.occurredOn} > ${halfYearAgo}`),
        spent: sum(sql`${transactions.kind} = 'expense' and ${transactions.occurredOn} > ${halfYearAgo}`),
      })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt), gte(transactions.occurredOn, yearAgo), lte(transactions.occurredOn, today))),
    db.select({ id: goals.id }).from(goals).where(and(eq(goals.userId, userId), sql`${goals.savedPaise} >= ${goals.targetPaise}`)),
    db.select({ id: debts.id }).from(debts).where(and(eq(debts.userId, userId), eq(debts.balancePaise, 0n))),
  ]);

  const value = held.reduce((total, h) => total + h.value, 0n);
  const cost = held.reduce((total, h) => total + h.cost, 0n);
  const mix = HOLDING_TYPES.map((type) => {
    const paise = held.filter((h) => h.row.type === type).reduce((total, h) => total + h.value, 0n);
    return { type, label: TYPE_LABEL[type], share: share(paise, value), amount: showAmounts ? rupees(paise) : null, paise };
  }).filter((m) => m.paise > 0n);

  const lots = held.flatMap((h) => h.lots);
  const achievements: ProfileView["achievements"] = [];
  const first = lots.map((l) => l.boughtOn).sort()[0];
  if (first && addMonths(first, 12) <= today) {
    let years = 1;
    while (addMonths(first, (years + 1) * 12) <= today) years++;
    achievements.push({ title: years === 1 ? "A year invested" : `${years} years invested`, detail: "Still holding their first investment" });
  }
  if (mix.length >= 3) {
    achievements.push({ title: "Well spread", detail: `Money across ${mix.length} kinds of investment` });
  }
  const recent = lots.filter((l) => l.boughtOn > yearAgo);
  const newMoney = recent.reduce((total, l) => total + l.costPaise, 0n);
  const fun = BigInt(money.fun);
  if (fun > 0n && newMoney >= fun) {
    achievements.push({
      title: "Invests before splurging",
      detail: `Put ${timesOver(newMoney, fun)} times as much into investments as into shopping, movies and travel this past year`,
    });
  }
  const earned = BigInt(money.earned);
  const kept = earned - BigInt(money.spent);
  if (earned > 0n && kept * 5n >= earned) {
    achievements.push({ title: "Strong saver", detail: `Kept ${(kept * 100n) / earned}% of income over the last six months` });
  }
  const months = new Set(recent.map((l) => l.boughtOn.slice(0, 7))).size;
  if (months >= 3) achievements.push({ title: "Steady investor", detail: `Invested in ${months} different months this past year` });
  if (reachedGoals.length > 0) {
    achievements.push({ title: "Goal reached", detail: `Saved up in full for ${reachedGoals.length === 1 ? "a goal" : `${reachedGoals.length} goals`}` });
  }
  if (clearedLoans.length > 0) {
    achievements.push({ title: "Loan cleared", detail: `Paid off ${clearedLoans.length === 1 ? "a loan" : `${clearedLoans.length} loans`} completely` });
  }

  const gain = value - cost;
  return {
    name: row.displayName,
    showAmounts,
    growth: cost > 0n ? `${gain < 0n ? "-" : "+"}${share(gain < 0n ? -gain : gain, cost)}%` : null,
    loss: gain < 0n,
    value: showAmounts ? rupees(value) : null,
    invested: showAmounts ? rupees(cost) : null,
    mix: mix.map(({ type, label, share, amount }) => ({ type, label, share, amount })),
    achievements,
  };
}

/** Whole rupees. Paise add nothing on a page made to be shared. */
const rupees = (paise: bigint) => formatINR(((paise + 50n) / 100n) * 100n);

/** One decimal place, rounded down so it never overstates. */
function timesOver(a: bigint, b: bigint): string {
  const tenths = (a * 10n) / b;
  return tenths % 10n === 0n ? `${tenths / 10n}` : `${tenths / 10n}.${tenths % 10n}`;
}
