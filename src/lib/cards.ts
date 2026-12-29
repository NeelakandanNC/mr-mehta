import type { Method } from "./categories";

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

/** Which colour a mark takes: money out, money in, or the period being compared with. */
export type Tone = "expense" | "income" | "before";
export type ChartMark = { tone: Tone; amount: string; /** 0 to 100 on the card's one scale */ size: number };

/** A chart put together for one question. The server picks the form and works out every number. */
export type ChartView = {
  /** The page it belongs to. */
  kind: "expense" | "income";
  title: string;
  periodLabel: string;
  headline: { label: string; amount: string };
  /** Columns run through time. Bars rank things. Pairs set two periods side by side. */
  form: "columns" | "bars" | "pairs";
  legend: { tone: Tone; label: string }[];
  /** One chart each, all on the same scale. */
  panels: {
    label: string | null;
    total: string;
    /** The usual level, drawn as a line across. */
    average: { amount: string; size: number } | null;
    points: { label: string; full: string; /** Not over yet */ partial: boolean; note: string | null; marks: ChartMark[] }[];
  }[];
  facts: { label: string; value: string }[];
  notes: string[];
};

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
  /** Links you made that nobody has used yet. */
  invites: { id: string; expires: string }[];
};

export type GoalView = {
  id: string;
  name: string;
  target: string;
  saved: string;
  left: string;
  /** 0 to 100 */
  progress: number;
  due: string;
  dueOn: string;
  monthly: string;
  reached: boolean;
  late: boolean;
};
export type DebtView = {
  id: string;
  name: string;
  balance: string;
  rate: string;
  monthly: string;
  interestNow: string;
  /** The month it ends under the plan, such as "March 2028". */
  clearBy: string | null;
  cleared: boolean;
};
/** What someone is saving for and what they owe, with how long each takes. */
export type PlanView = {
  goals: GoalView[];
  debts: DebtView[];
  owed: string;
  order: "highest_rate" | "smallest_balance";
  extra: string;
  payoff: { by: string; months: string; interest: string; /** Compared with paying only the usual amounts. */ saves: string | null; sooner: string | null } | null;
  /** Why no end date can be given. */
  problem: string | null;
  /** Goals and extra loan payments, each month. */
  needed: string;
  budget: { spare: string; months: number; short: string | null } | null;
};

/** The page someone shares. Amounts are left out entirely unless they chose to show them. */
export type ProfileView = {
  name: string;
  showAmounts: boolean;
  growth: string | null;
  loss: boolean;
  value: string | null;
  invested: string | null;
  mix: { type: HoldingView["type"]; label: string; share: string; amount: string | null }[];
  achievements: { title: string; detail: string }[];
};

/** What stood out in a sales call, and what to ask back. */
export type PitchView = {
  title: string;
  signs: { finding: string; question: string; sure: number }[];
  /** Set when they asked for something a real bank never asks for. */
  alarm: string | null;
  footer: string;
  /** Code of the language the card is written in. */
  language: string;
};

/** One thing a connected app can do. */
export type AppToolView = {
  name: string;
  title: string;
  about: string;
  /** It changes something, or might, so it waits for a yes every time. */
  asks: boolean;
  on: boolean;
};

/** "review" means signed in, but its tools are not turned on yet. */
export type ConnectionStatus = "sign_in" | "review" | "on";
export type AppView = { id: string; name: string; host: string; status: ConnectionStatus; tools: AppToolView[] };

/** "unclear" means the app never answered, so it may or may not have happened. */
export type ActionStatus = "waiting" | "running" | "done" | "failed" | "unclear" | "declined" | "expired";
export type ApprovalView = {
  id: string;
  app: string;
  title: string;
  details: { label: string; value: string }[];
  status: ActionStatus;
};

/** A call the voice agent is ready to make. */
export type CallView = {
  institution: string;
  about: string;
  details: string;
  name: string;
  language: string;
  /** Marks the call as this person's. It says nothing about them. */
  caller: string;
};

export type Card =
  | { type: "entries"; title: "added" | "changed" | "undone" | "found"; entries: EntryView[] }
  | { type: "spending"; spending: SpendingView }
  | { type: "chart"; chart: ChartView }
  | { type: "holdings"; holdings: HoldingView[] }
  | { type: "portfolio"; portfolio: PortfolioView }
  | { type: "tax"; tax: TaxView }
  | { type: "family"; family: FamilyView }
  | { type: "pitch"; pitch: PitchView }
  | { type: "plan"; plan: PlanView }
  | { type: "approval"; approval: ApprovalView }
  | { type: "call"; call: CallView };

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
  plan: PlanView;
  /** Set while a public page is on. */
  profile: { slug: string; view: ProfileView } | null;
  tax: TaxView | null;
  taxProblem: string | null;
  apps: AppView[];
  /** False until this site has a key to lock sign-ins with. */
  canConnect: boolean;
};

/** What a row in an uploaded file can be saved as. */
export const ROW_TYPES = {
  expense: "Expense",
  income: "Income",
  card_bill: "Card bill",
  cash_withdrawal: "Cash withdrawal",
  own_transfer: "Own transfer",
  fd: "Fixed deposit",
  mutual_fund: "Mutual fund",
  equity: "Shares",
  bond: "Bond",
} as const;
export type RowType = keyof typeof ROW_TYPES;

/** One line read from a file, waiting for the user to check it. */
export type ReviewRow = {
  type: RowType;
  date: string;
  name: string;
  /** Digits as printed, such as "1,240.00". */
  amount: string;
  /** Money came in rather than went out. */
  incoming: boolean;
  category: string | null;
  /** How sure Prism is of the type, 0 to 100. */
  sure: number;
  /** How it was paid, when the file shows it. */
  method: Method | null;
  rate: string;
  maturesOn: string;
  units: string;
  /** Ticked to be saved. */
  include: boolean;
  /** Why the row needs a look. */
  note: string | null;
};

export type ReviewView = {
  issuer: string;
  isCard: boolean;
  rows: ReviewRow[];
  moneyIn: string;
  moneyOut: string;
  /** Whether opening balance, plus money in, less money out, gives the closing balance. */
  balances: boolean | null;
  /** Lines that had no readable amount. */
  unread: number;
};
