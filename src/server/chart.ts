import "server-only";
import { and, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { transactions, transactionSplits } from "@/db/schema";
import type { ChartMark, ChartView, Tone } from "@/lib/cards";
import { INCOME_CATEGORIES, label } from "@/lib/categories";
import { addDays, addMonths, daysBetween, friendlyDate, isRealDate, periodRange, type Period } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { share } from "./spending";
import { InputError } from "./transactions";

export const SPLITS = ["month", "week", "day", "weekday", "category", "place", "payment_method"] as const;
export type Split = (typeof SPLITS)[number];
export type ChartQuery = {
  show: "spending" | "income" | "both";
  by: Split;
  categories?: string[];
  last_months?: number;
  period?: Period;
  from?: string;
  to?: string;
  compare?: boolean;
};

export type Row = { on: string; kind: "expense" | "income"; paise: bigint; category: string | null; place: string | null; methods: { method: string; paise: bigint }[] };
type Range = { from: string; to: string };

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MAX_BARS = 8;

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(utc(date));
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const monthName = (date: string) => format(date, { month: "long", year: "numeric" });
const mondayOf = (date: string) => addDays(date, -((utc(date).getUTCDay() + 6) % 7));
const add = (paise: bigint[]) => paise.reduce((a, b) => a + b, 0n);
/** Rounded half up to the rupee: an average to the paisa is noise. */
const mean = (paise: bigint[]) => {
  const n = BigInt(paise.length) * 100n;
  return ((2n * add(paise) + n) / (2n * n)) * 100n;
};
const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

export function chartRange(q: ChartQuery, today: string): Range & { label: string } {
  if (q.from || q.to) {
    const from = q.from ?? q.to!;
    const to = q.to ?? today;
    if (!isRealDate(from) || !isRealDate(to) || from > to) throw new InputError("Use real dates as YYYY-MM-DD, with `from` on or before `to`.");
    if (daysBetween(from, to) > 731) throw new InputError("Ask for two years or less.");
    return { from, to, label: `${friendlyDate(from, today)} to ${friendlyDate(to, today)}` };
  }
  const months = q.last_months ?? (q.period ? undefined : q.by === "month" ? 6 : q.by === "week" || q.by === "weekday" ? 3 : undefined);
  if (months) {
    const from = addMonths(monthStart(today), 1 - months);
    return { from, to: today, label: months === 1 ? "this month" : `last ${months} months` };
  }
  const period = q.period ?? "this_month";
  return { ...periodRange(period, today), label: period.replaceAll("_", " ") };
}

/** The stretch before, cut to the same length, so half a month is never set against a whole one. */
export function rangeBefore({ from, to }: Range): Range {
  const wholeMonths = from.endsWith("-01");
  if (!wholeMonths) {
    const days = daysBetween(from, to) + 1;
    return { from: addDays(from, -days), to: addDays(from, -1) };
  }
  const months = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
  const monthOver = addDays(to, 1).endsWith("-01");
  return { from: addMonths(from, -months), to: monthOver ? addDays(from, -1) : addMonths(to, -months) };
}

function rangeName(range: Range, today: string): string {
  const oneMonth = range.from.slice(0, 7) === range.to.slice(0, 7) && range.from.endsWith("-01");
  if (oneMonth && addDays(range.to, 1).endsWith("-01")) return monthName(range.from);
  if (range.from === range.to) return friendlyDate(range.from, today);
  const day = (d: string) => format(d, { day: "numeric", month: "short", year: d.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
  return `${day(range.from)} to ${day(range.to)}`;
}

type Slot = { key: string; label: string; full: string; partial: boolean };

/** Every month, week or day in the range, including the ones with nothing in them. */
function timeSlots(by: "month" | "week" | "day", { from, to }: Range, today: string): Slot[] {
  const slots: Slot[] = [];
  const start = by === "month" ? monthStart(from) : by === "week" ? mondayOf(from) : from;
  for (let at = start; at <= to; ) {
    const next = by === "month" ? addMonths(at, 1) : addDays(at, by === "week" ? 7 : 1);
    const end = addDays(next, -1);
    slots.push({
      key: at,
      label: by === "month" ? format(at, { month: "short" }) : by === "week" ? format(at, { day: "numeric", month: "short" }) : String(utc(at).getUTCDate()),
      full: by === "month" ? monthName(at) : by === "week" ? `Week of ${format(at, { day: "numeric", month: "long" })}` : format(at, { day: "numeric", month: "long" }),
      // Cut short at either end, or still going on.
      partial: at < from || end > to || (by !== "day" && end >= today),
    });
    at = next;
  }
  return slots;
}

const slotOf = (by: Split, on: string) => (by === "month" ? monthStart(on) : by === "week" ? mondayOf(on) : on);

/** Totals for each thing a row can be ranked by. Spelling of a place may vary in capitals. */
function rank(rows: Row[], by: Split): Map<string, { label: string; paise: bigint; count: number }> {
  const groups = new Map<string, { label: string; paise: bigint; count: number }>();
  const put = (key: string, name: string, paise: bigint) => {
    const g = groups.get(key) ?? { label: name, paise: 0n, count: 0 };
    groups.set(key, { ...g, paise: g.paise + paise, count: g.count + 1 });
  };
  for (const r of rows) {
    if (by === "payment_method") r.methods.forEach((m) => put(m.method, label(m.method), m.paise));
    else if (by === "place") {
      const place = r.place?.trim();
      put(place ? place.toLowerCase() : "", place || "Not given", r.paise);
    } else put(r.category ?? "other", label(r.category ?? "other"), r.paise);
  }
  return groups;
}

/** Turns rows into the chart that fits the question. Pure, so it can be tested. */
export function buildChart(q: ChartQuery, rows: Row[], before: Row[], range: Range & { label: string }, today: string, firstRecord: string | null): ChartView {
  const kinds = q.show === "both" ? (["income", "expense"] as const) : ([q.show === "income" ? "income" : "expense"] as const);
  const word = q.show === "income" ? "Income" : q.show === "both" ? "Income and spending" : "Spending";
  const names = (q.categories ?? []).map((c) => label(c).toLowerCase());
  const subject = names.length ? `${word} on ${list(names)}`.replace("Income on", "Income from") : word;
  const sum = (from: Row[], kind?: Row["kind"]) => add(from.filter((r) => !kind || r.kind === kind).map((r) => r.paise));
  const tone = kinds.at(-1)!;
  const notes: string[] = [];

  if (q.compare) {
    const old = rangeBefore(range);
    const [now, then] = [rank(rows, by(q)), rank(before, by(q))];
    const all = [...new Set([...now.keys(), ...then.keys()])]
      .map((key) => ({ key, label: (now.get(key) ?? then.get(key))!.label, now: now.get(key)?.paise ?? 0n, then: then.get(key)?.paise ?? 0n }))
      .sort((a, b) => (b.now > a.now ? 1 : b.now < a.now ? -1 : b.then > a.then ? 1 : -1));
    const shown = fold(all, (rest) => ({ key: "rest", label: `${rest.length} others`, now: add(rest.map((r) => r.now)), then: add(rest.map((r) => r.then)) }));
    const top = largest(shown.flatMap((r) => [r.now, r.then]));
    const [total, was] = [sum(rows), sum(before)];
    const mover = all.reduce<(typeof all)[number] | null>((a, b) => (a && abs(a.now - a.then) >= abs(b.now - b.then) ? a : b), null);
    return {
      kind: tone, title: subject,
      periodLabel: `${rangeName(range, today)} against ${rangeName(old, today)}`,
      headline: { label: rangeName(range, today), amount: formatINR(total) },
      form: "pairs",
      legend: [{ tone, label: rangeName(range, today) }, { tone: "before", label: rangeName(old, today) }],
      panels: [{
        label: null, total: formatINR(total), average: null,
        points: shown.map((r) => ({
          label: r.label, full: r.label, partial: false, note: change(r.now, r.then),
          marks: [mark(tone, r.now, top), mark("before", r.then, top)],
        })),
      }],
      facts: [
        { label: rangeName(old, today), value: formatINR(was) },
        { label: "Change", value: was === 0n ? "Nothing to compare with" : change(total, was) },
        ...(mover && all.length > 1 && mover.now !== mover.then ? [{ label: "Biggest change", value: `${mover.label}, ${change(mover.now, mover.then).toLowerCase()}` }] : []),
      ],
      notes,
    };
  }

  if (q.by === "month" || q.by === "week" || q.by === "day") {
    const unit = q.by;
    // Months before the book began would drag the average down.
    const from = firstRecord && firstRecord > range.from ? firstRecord : range.from;
    if (from > range.from && slotOf(unit, from) !== slotOf(unit, range.from)) notes.push(`Your book starts on ${format(from, { day: "numeric", month: "long", year: "numeric" })}.`);
    const slots = timeSlots(unit, { from: slotOf(unit, from) < range.from ? range.from : slotOf(unit, from), to: range.to }, today).map((slot, i) =>
      // A first month that the book joined part-way is not a whole one.
      i === 0 && unit === "month" && from > addDays(slot.key, 6) ? { ...slot, partial: true } : slot,
    );
    const groups = q.categories && q.categories.length > 1 ? q.categories.map((c) => ({ label: label(c), rows: rows.filter((r) => r.category === c) })) : [{ label: null, rows }];
    const panels = groups.map((g) => {
      const totals = new Map<string, bigint>();
      for (const r of g.rows) {
        const key = `${slotOf(unit, r.on)} ${r.kind}`;
        totals.set(key, (totals.get(key) ?? 0n) + r.paise);
      }
      const at = (slot: Slot, kind: string) => totals.get(`${slot.key} ${kind}`) ?? 0n;
      const whole = slots.filter((s) => !s.partial);
      return { ...g, at, whole, average: kinds.length === 1 && whole.length > 1 ? mean(whole.map((s) => at(s, tone))) : null };
    });
    const top = largest(panels.flatMap((p) => slots.flatMap((s) => kinds.map((k) => p.at(s, k)))));
    const only = panels.length === 1 ? panels[0] : null;
    const each = { month: "a month", week: "a week", day: "a day" }[unit];
    const facts: ChartView["facts"] = [];
    let headline = { label: "In all", amount: formatINR(sum(rows)) };
    if (only && kinds.length === 2) {
      const left = sum(rows, "income") - sum(rows, "expense");
      headline = { label: left < 0n ? "Spent more than came in, by" : "Left over", amount: formatINR(abs(left)) };
      facts.push({ label: "Came in", value: formatINR(sum(rows, "income")) }, { label: "Went out", value: formatINR(sum(rows, "expense")) });
      if (slots.length <= 6) facts.push(...slots.map((s) => ({ label: `${s.full}${s.partial ? " so far" : ""}`, value: leftOver(only.at(s, "income"), only.at(s, "expense")) })));
    } else if (only) {
      if (only.average !== null) headline = { label: `Average ${each}`, amount: formatINR(only.average) };
      const best = slots.reduce((a, b) => (only.at(b, tone) > only.at(a, tone) ? b : a), slots[0]);
      facts.push({ label: "Highest", value: `${best.full}, ${formatINR(only.at(best, tone))}` });
      const [last, prior] = [only.whole.at(-1), only.whole.at(-2)];
      if (last && prior && unit !== "day") facts.push({ label: `${last.full} against the one before`, value: change(only.at(last, tone), only.at(prior, tone)) });
      const current = slots.at(-1);
      if (current?.partial && range.to === today && unit !== "day") facts.push({ label: `This ${unit} so far`, value: formatINR(only.at(current, tone)) });
      if (only.average !== null) facts.push({ label: "In all", value: formatINR(sum(rows)) });
    }
    return {
      kind: tone, title: `${subject}, ${{ month: "month by month", week: "week by week", day: "day by day" }[unit]}`,
      periodLabel: range.label, headline, form: "columns",
      legend: kinds.length === 2 ? [{ tone: "income", label: "Came in" }, { tone: "expense", label: "Went out" }] : [],
      panels: panels.map((p) => ({
        label: p.label, total: formatINR(sum(p.rows)),
        average: p.average === null ? null : { amount: formatINR(p.average), size: size(p.average, top) },
        points: slots.map((s) => ({ label: s.label, full: s.full, partial: s.partial, note: null, marks: kinds.map((k) => mark(k, p.at(s, k), top)) })),
      })),
      facts, notes,
    };
  }

  if (q.by === "weekday") {
    const totals = WEEKDAYS.map((_, i) => kinds.map((k) => sum(rows.filter((r) => (utc(r.on).getUTCDay() + 6) % 7 === i), k)));
    const top = largest(totals.flat());
    const best = totals.reduce((a, t, i) => (add(t) > add(totals[a]) ? i : a), 0);
    return {
      kind: tone, title: `${subject}, by day of the week`, periodLabel: range.label,
      headline: { label: `${WEEKDAYS[best]}s`, amount: formatINR(add(totals[best])) }, form: "columns",
      legend: kinds.length === 2 ? [{ tone: "income", label: "Came in" }, { tone: "expense", label: "Went out" }] : [],
      panels: [{
        label: null, total: formatINR(sum(rows)), average: null,
        points: WEEKDAYS.map((day, i) => ({ label: day.slice(0, 3), full: `${day}s`, partial: false, note: null, marks: kinds.map((k, j) => mark(k, totals[i][j], top)) })),
      }],
      facts: kinds.length === 1 ? [{ label: "Share of the total", value: `${share(add(totals[best]), sum(rows))}%` }, { label: "In all", value: formatINR(sum(rows)) }] : [],
      notes,
    };
  }

  const ranked = [...rank(rows, q.by).values()].sort((a, b) => (b.paise > a.paise ? 1 : -1));
  const total = add(ranked.map((r) => r.paise));
  const shown = fold(ranked, (rest) => ({ label: `${rest.length} others`, paise: add(rest.map((r) => r.paise)), count: rest.reduce((n, r) => n + r.count, 0) }));
  const top = largest(shown.map((r) => r.paise));
  return {
    kind: tone, title: `${subject}, by ${{ category: q.show === "income" ? "source" : "category", place: "place", payment_method: "way of paying" }[q.by]}`,
    periodLabel: range.label, headline: { label: "In all", amount: formatINR(total) }, form: "bars", legend: [],
    panels: [{
      label: null, total: formatINR(total), average: null,
      points: shown.map((r) => ({ label: r.label, full: r.label, partial: false, note: `${share(r.paise, total)}%, ${r.count} ${r.count === 1 ? "entry" : "entries"}`, marks: [mark(tone, r.paise, top)] })),
    }],
    facts: [], notes: q.by === "place" ? ["Entries with no shop are listed by their note."] : notes,
  };
}

const by = (q: ChartQuery): Split => (q.by === "place" || q.by === "payment_method" ? q.by : "category");
const abs = (n: bigint) => (n < 0n ? -n : n);
const largest = (paise: bigint[]) => paise.reduce((a, b) => (b > a ? b : a), 1n);
const size = (paise: bigint, top: bigint) => Number((paise * 1000n) / top) / 10;
const mark = (tone: Tone, paise: bigint, top: bigint): ChartMark => ({ tone, amount: formatINR(paise), size: size(paise, top) });

const leftOver = (income: bigint, spent: bigint) => `${formatINR(abs(income - spent))} ${spent > income ? "short" : "left"}`;

/** Keeps the largest few and adds up the rest. */
function fold<T>(rows: T[], rest: (rows: T[]) => T): T[] {
  return rows.length <= MAX_BARS ? rows : [...rows.slice(0, MAX_BARS - 1), rest(rows.slice(MAX_BARS - 1))];
}

export function change(now: bigint, then: bigint): string {
  if (now === then) return "No change";
  const words = `${formatINR(abs(now - then))} ${now > then ? "more" : "less"}`;
  if (then === 0n) return words;
  const percent = (abs(now - then) * 200n + then) / (2n * then);
  return `${words} (${percent === 0n ? "under 1" : percent}%)`;
}

async function readRows(userId: string, q: ChartQuery, range: Range): Promise<Row[]> {
  const db = getDb();
  const kinds = q.show === "both" ? (["expense", "income"] as const) : q.show === "income" ? (["income"] as const) : (["expense"] as const);
  const where = and(
    eq(transactions.userId, userId),
    inArray(transactions.kind, [...kinds]),
    isNull(transactions.deletedAt),
    gte(transactions.occurredOn, range.from),
    lte(transactions.occurredOn, range.to),
    q.categories?.length
      ? or(inArray(transactions.category, q.categories), q.categories.includes("other") ? isNull(transactions.category) : undefined)
      : undefined,
  );
  const rows = await db
    .select({ id: transactions.id, on: transactions.occurredOn, kind: transactions.kind, paise: transactions.amountPaise, category: transactions.category, merchant: transactions.merchant, note: transactions.note })
    .from(transactions)
    .where(where);
  const methods = new Map<string, Row["methods"]>();
  if (q.by === "payment_method") {
    const splits = await db
      .select({ id: transactionSplits.transactionId, method: transactionSplits.method, paise: transactionSplits.amountPaise })
      .from(transactionSplits)
      .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .where(where);
    for (const s of splits) methods.set(s.id, [...(methods.get(s.id) ?? []), { method: s.method, paise: abs(s.paise) }]);
  }
  return rows.map((r) => ({ on: r.on, kind: r.kind as Row["kind"], paise: r.paise, category: r.category, place: r.merchant ?? r.note, methods: methods.get(r.id) ?? [] }));
}

/** Null when there is nothing to draw. */
export async function getChart(userId: string, asked: ChartQuery, today: string): Promise<ChartView | null> {
  if (asked.compare && asked.show === "both") throw new InputError("Compare spending or income, one at a time.");
  // Income only belongs beside spending over time, and never beside something like groceries.
  const overTime = ["month", "week", "day", "weekday"].includes(asked.by);
  const onlySpent = asked.categories?.length && !asked.categories.some((c) => (INCOME_CATEGORIES as readonly string[]).includes(c));
  const q: ChartQuery = asked.show === "both" && (!overTime || onlySpent) ? { ...asked, show: "spending" } : asked;
  if (q.by === "day" && daysBetween(chartRange(q, today).from, chartRange(q, today).to) > 31) throw new InputError("Day by day covers 31 days at most. Use week or month for longer.");
  const range = chartRange(q, today);
  const [rows, before, first] = [
    await readRows(userId, q, range),
    q.compare ? await readRows(userId, q, rangeBefore(range)) : [],
    await getDb()
      .select({ on: sql<string | null>`min(${transactions.occurredOn})::text` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt))),
  ];
  if (rows.length + before.length === 0) return null;
  return buildChart(q, rows, before, range, today, first[0]?.on ?? null);
}
