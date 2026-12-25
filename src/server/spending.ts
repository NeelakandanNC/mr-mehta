import "server-only";
import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { transactions } from "@/db/schema";
import type { CalendarView, FlowView, MonthBar, SpendingView } from "@/lib/cards";
import { label } from "@/lib/categories";
import { addDays, addMonths, daysBetween, friendlyDate, isRealDate, periodRange, todayIST, type Period } from "@/lib/date";
import { formatINR, formatShort } from "@/lib/money/format";
import { InputError } from "./transactions";

const PERIOD_LABEL: Record<Period, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last_7_days: "Last 7 days",
  this_month: "This month",
  last_month: "Last month",
  this_tax_year: "This tax year",
};

/** Part of a whole as a percentage with one decimal, rounded half up, in integers. */
export function share(part: bigint, whole: bigint): string {
  if (whole === 0n) return "0.0";
  const tenths = (part * 2000n + whole) / (2n * whole);
  return `${tenths / 10n}.${tenths % 10n}`;
}

type Query = { period?: Period; from?: string; to?: string; category?: string };

/** Expenses only: transfers and investments are never spending. */
export const querySpending = (userId: string, query: Query, today = todayIST()) =>
  queryFlow(userId, "expense", query, today);
export const queryIncome = (userId: string, query: Query, today = todayIST()) =>
  queryFlow(userId, "income", query, today);

async function queryFlow(
  userId: string,
  kind: "expense" | "income",
  query: Query,
  today: string,
): Promise<SpendingView> {
  let range: { from: string; to: string };
  let periodLabel: string;
  if (query.from || query.to) {
    const from = query.from ?? query.to!;
    const to = query.to ?? today;
    if (!isRealDate(from) || !isRealDate(to) || from > to) {
      throw new InputError("Use real dates as YYYY-MM-DD, with `from` on or before `to`.");
    }
    range = { from, to };
    periodLabel =
      from === to
        ? friendlyDate(from, today)
        : `${friendlyDate(from, today)} to ${friendlyDate(to, today)}`;
  } else {
    const period = query.period ?? "this_month";
    range = periodRange(period, today);
    periodLabel = PERIOD_LABEL[period];
  }

  const sum = sql<string>`sum(${transactions.amountPaise})`;
  const rows = await getDb()
    .select({ category: transactions.category, sum, count: sql<number>`count(*)::int` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, kind),
        isNull(transactions.deletedAt),
        gte(transactions.occurredOn, range.from),
        lte(transactions.occurredOn, range.to),
        query.category ? eq(transactions.category, query.category) : undefined,
      ),
    )
    .groupBy(transactions.category)
    .orderBy(desc(sum), transactions.category);

  const totals = rows.map((r) => ({ ...r, paise: BigInt(r.sum), category: r.category ?? "other" }));
  const total = totals.reduce((acc, r) => acc + r.paise, 0n);
  const largest = totals[0]?.paise ?? 1n;

  return {
    kind,
    ...range,
    periodLabel,
    total: formatINR(total),
    totalPaise: total.toString(),
    count: totals.reduce((acc, r) => acc + r.count, 0),
    categories: totals.map((r) => ({
      category: r.category,
      label: label(r.category),
      amount: formatINR(r.paise),
      count: r.count,
      share: share(r.paise, total),
      width: Number((r.paise * 1000n) / largest) / 10,
    })),
  };
}

/** Totals for the last six months, oldest first, with empty months kept. */
export async function monthlyTotals(
  userId: string,
  kind: "expense" | "income",
  today = todayIST(),
): Promise<MonthBar[]> {
  const months = [5, 4, 3, 2, 1, 0].map((n) => addMonths(`${today.slice(0, 7)}-01`, -n).slice(0, 7));
  const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
  const rows = await getDb()
    .select({ month, sum: sql<string>`sum(${transactions.amountPaise})` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, kind),
        isNull(transactions.deletedAt),
        gte(transactions.occurredOn, `${months[0]}-01`),
        lte(transactions.occurredOn, today),
      ),
    )
    .groupBy(month);
  const byMonth = new Map(rows.map((r) => [r.month, BigInt(r.sum)]));
  const totals = months.map((m) => byMonth.get(m) ?? 0n);
  const largest = totals.reduce((a, b) => (b > a ? b : a), 1n);
  const name = (m: string, style: "short" | "long") =>
    new Intl.DateTimeFormat("en-IN", { month: style, timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
  return months.map((m, i) => ({
    month: name(m, "short"),
    fullMonth: `${name(m, "long")} ${m.slice(0, 4)}`,
    amount: formatINR(totals[i]),
    height: Number((totals[i] * 1000n) / largest) / 10,
  }));
}

/** This month's spending against this month's income. */
export function monthFlow(received: bigint, spent: bigint): FlowView | null {
  if (received <= 0n) return null;
  const over = spent > received;
  return {
    received: formatINR(received),
    gap: formatINR(over ? spent - received : received - spent),
    over,
    spentWidth: over ? 100 : Number((spent * 1000n) / received) / 10,
  };
}

/** Every day of the current month with what was spent on it. */
export async function spendingCalendar(userId: string, today = todayIST()): Promise<CalendarView> {
  const first = `${today.slice(0, 7)}-01`;
  const length = daysBetween(first, addMonths(first, 1));
  const rows = await getDb()
    .select({ on: transactions.occurredOn, sum: sql<string>`sum(${transactions.amountPaise})` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        isNull(transactions.deletedAt),
        gte(transactions.occurredOn, first),
        lte(transactions.occurredOn, today),
      ),
    )
    .groupBy(transactions.occurredOn);
  const byDay = new Map(rows.map((r) => [r.on, BigInt(r.sum)]));
  const spent = [...byDay.values()];
  const start = new Date(`${first}T00:00:00Z`);
  return {
    month: new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(start),
    offset: start.getUTCDay(),
    days: Array.from({ length }, (_, i) => {
      const date = addDays(first, i);
      const paise = byDay.get(date);
      return {
        date,
        day: i + 1,
        amount: paise === undefined ? null : formatINR(paise),
        short: paise === undefined ? null : formatShort(paise),
        // By rank, so that one rent day doesn't make every other day look empty.
        level: paise === undefined ? 0 : Math.ceil((4 * spent.filter((s) => s <= paise).length) / spent.length),
        when: date === today ? "today" : date < today ? "past" : "future",
      };
    }),
  };
}
