/** Dates are plain "YYYY-MM-DD" strings in Indian Standard Time. */

export const IST = "Asia/Kolkata";

export function todayIST(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(now);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Same day of the month, or the month's last day when it is shorter. */
export function addMonths(value: string, months: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0));
  last.setUTCDate(Math.min(day, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function weekday(value: string): string {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

/** "Today", "Yesterday" or "12 Dec" (with the year when it is not this year). */
export function friendlyDate(value: string, today: string): string {
  if (value === today) return "Today";
  if (value === addDays(today, -1)) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: value.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export const PERIODS = [
  "today",
  "yesterday",
  "last_7_days",
  "this_month",
  "last_month",
  "this_tax_year",
] as const;
export type Period = (typeof PERIODS)[number];

export function periodRange(period: Period, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (period) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = addDays(today, -1);
      return { from: day, to: day };
    }
    case "last_7_days":
      return { from: addDays(today, -6), to: today };
    case "this_month":
      return { from: monthStart, to: today };
    case "last_month": {
      const to = addDays(monthStart, -1);
      return { from: `${to.slice(0, 7)}-01`, to };
    }
    case "this_tax_year": {
      const year = Number(today.slice(0, 4)) - (today.slice(5) < "04-01" ? 1 : 0);
      return { from: `${year}-04-01`, to: today };
    }
  }
}

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads a date as Indian documents print it, day first. Returns null if it is not a real date. */
export function printedDate(text: string): string | null {
  const t = text.trim().toLowerCase();
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dayFirst = t.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s/.,-]+(\d{1,2}|[a-z]{3,9})[\s/.,-]+(\d{4}|\d{2})(?!\d)/);
  const monthFirst = t.match(/^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  const parts = iso
    ? [iso[1], iso[2], iso[3]]
    : dayFirst
      ? [dayFirst[3], dayFirst[2], dayFirst[1]]
      : monthFirst
        ? [monthFirst[3], monthFirst[1], monthFirst[2]]
        : null;
  if (!parts) return null;
  const month = /^\d/.test(parts[1]) ? Number(parts[1]) : MONTH_NAMES.indexOf(parts[1].slice(0, 3)) + 1;
  const year = parts[0].length === 2 ? `20${parts[0]}` : parts[0];
  const date = `${year}-${String(month).padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  return isRealDate(date) ? date : null;
}
