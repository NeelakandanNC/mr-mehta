/** Typed data the server sends for the client's fixed set of card components. */

export type EntrySource = { method: string; account: string | null; amount: string };

export type EntryView = {
  id: string;
  batchId: string;
  kind: "expense" | "income" | "transfer" | "investment";
  /** Integer paise as a string, because JSON has no bigint. */
  amountPaise: string;
  amount: string;
  occurredOn: string;
  dateLabel: string;
  time: string | null;
  merchant: string | null;
  category: string | null;
  note: string | null;
  sources: EntrySource[];
  assumptions: string[];
  undone: boolean;
};

/** Money out or in over a period, split by category. */
export type SpendingView = {
  kind: "expense" | "income";
  from: string;
  to: string;
  periodLabel: string;
  total: string;
  /** Integer paise as a string. */
  totalPaise: string;
  count: number;
  categories: {
    category: string;
    label: string;
    amount: string;
    count: number;
    /** Percent of the total, one decimal place. */
    share: string;
    /** Bar length relative to the largest category, 0 to 100. */
    width: number;
  }[];
};

export type MonthBar = { month: string; fullMonth: string; amount: string; height: number };

/** What this month's income has gone on so far. */
export type FlowView = { received: string; gap: string; over: boolean; /** 0 to 100 */ spentWidth: number };

export type CalendarView = {
  month: string;
  /** Empty squares before the 1st, in weeks that start on Sunday. */
  offset: number;
  days: {
    date: string;
    day: number;
    amount: string | null;
    short: string | null;
    /** 0 for nothing spent, then 1 to 4 by how the day ranks in the month. */
    level: number;
    when: "past" | "today" | "future";
  }[];
};

export type HoldingView = {
  id: string;
  type: "fd" | "equity" | "mutual_fund" | "bond";
  name: string;
  platform: string | null;
  detail: string;
  invested: string;
  value: string;
  gain: string | null;
  gainPercent: string | null;
  loss: boolean;
  priceLabel: string | null;
  maturity: { on: string; daysLeft: number; amount: string | null; progress: number } | null;
  lots: { id: string; date: string; units: string | null; cost: string; term: string | null }[];
  assumptions: string[];
};

export type PortfolioView = {
  value: string;
  invested: string;
  gain: string;
  gainPercent: string;
  loss: boolean;
  someAtCost: boolean;
  mix: { type: HoldingView["type"]; label: string; amount: string; share: string }[];
  holdings: HoldingView[];
  notes: string[];
};

export type Line = { label: string; amount: string };
export type RegimeView = { total: string; lines: Line[] };

export type TaxView = {
  taxYear: string;
  income: Line[];
  new: RegimeView;
  old: RegimeView;
  better: "new" | "old" | "same";
  difference: string;
  /** What filling every common old-regime deduction would do. */
  whatIf: string | null;
  notes: string[];
  assumptions: string[];
  missing: string[];
  sources: { title: string; section: string; url: string; verified: boolean }[];
};

export type FamilyMemberView = {
  name: string;
  isYou: boolean;
  share: "totals" | "full";
  invested: string;
  income: string;
  spent: string;
  /** Bar lengths, 0 to 100, on one scale for the whole family. */
  incomeWidth: number;
  spentWidth: number;
  /** Only when this member shares full details. */
  details: { mix: Line[]; spending: Line[] } | null;
};

export type FamilyView = {
  name: string;
  invested: string;
  income: string;
  spent: string;
  yourShare: "totals" | "full";
  members: FamilyMemberView[];
};

export type Card =
  | { type: "entries"; title: "added" | "changed" | "undone" | "found"; entries: EntryView[] }
  | { type: "spending"; spending: SpendingView }
  | { type: "holdings"; holdings: HoldingView[] }
  | { type: "portfolio"; portfolio: PortfolioView }
  | { type: "tax"; tax: TaxView }
  | { type: "family"; family: FamilyView };

/** Everything the fixed pages show. */
export type Overview = {
  expense: {
    month: SpendingView;
    months: MonthBar[];
    change: string | null;
    recent: EntryView[];
    calendar: CalendarView;
    /** Null until some income is recorded this month. */
    flow: FlowView | null;
  };
  income: { month: SpendingView; year: SpendingView; months: MonthBar[]; recent: EntryView[] };
  portfolio: PortfolioView;
  family: FamilyView | null;
  tax: TaxView | null;
  taxProblem: string | null;
};
