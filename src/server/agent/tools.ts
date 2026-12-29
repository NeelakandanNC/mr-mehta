import "server-only";
import { z } from "zod";
import type { Card, EntryView, HoldingView } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, METHODS } from "@/lib/categories";
import { PERIODS } from "@/lib/date";
import type { ToolSpec } from "@/server/sarvam/chat";
import { TAX_SKILLS, loadTaxSkill } from "@/tax/skills";
import { ORDERS } from "@/lib/money/plan";
import { getFamily } from "@/server/family";
import type { AppTool } from "@/server/mcp/agent-tools";
import { getPlan, saveDebt, saveDebtPlan, saveGoal } from "@/server/plan";
import { checkPitch } from "@/server/pitch";
import { callerId, callsReady } from "@/server/voice-agent";
import { CALL_LANGUAGES } from "@/lib/call";
import { redact } from "@/lib/redact";
import { addHoldings, getPortfolio, HOLDING_TYPES, updatePrice } from "@/server/holdings";
import { getChart, SPLITS } from "@/server/chart";
import { queryIncome, querySpending } from "@/server/spending";
import { getTax, saveTaxDetails, TAX_DETAILS, type TaxDetail } from "@/server/tax";
import { undoLast } from "@/server/undo";
import {
  addTransactions,
  editTransaction,
  InputError,
  recentEntries,
} from "@/server/transactions";

/** Set by the server for one user message. The model never supplies any of this. */
export type ToolContext = {
  userId: string;
  batchId: string;
  entryMethod: "voice" | "text";
  /** The language the message was spoken in, if it was spoken. */
  language?: string | null;
  today: string;
  onCard: (card: Card) => void;
  /** Entries already saved for this message, so a repeated call can't double them. */
  saved: Set<string>;
  /** Tools from the apps the user connected. */
  apps?: Map<string, AppTool>;
  /** Set once an app's words are in front of the model. */
  readApp?: boolean;
};

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const amount = z.string().max(80).describe('As said, digits plus unit: "450", "1.5 lakh"');
const source = z.object({
  method: z.enum(METHODS).optional(),
  account_name: z.string().max(60).optional().describe('Bank, card or wallet, e.g. "HDFC"'),
  account_last4: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
});
const categories = [...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])] as [
  string,
  ...string[],
];
const category = z
  .enum(categories)
  .describe(
    `Expenses: ${EXPENSE_CATEGORIES.join(", ")}. Income: ${INCOME_CATEGORIES.join(", ")}. None for transfers. Vegetables, milk, provisions and a trip to the bazaar or market are groceries. A bonus is salary.`,
  );

const entry = z.object({
  kind: z.enum(["expense", "income", "transfer"]),
  amount,
  date: date.optional().describe("Leave out if not said"),
  time: z.string().optional().describe("24-hour HH:MM, only if said"),
  merchant: z.string().max(120).optional().describe("Shop, app or person paid, or who paid you"),
  category: category.optional(),
  note: z.string().max(280).optional().describe("What it was for, in a few words"),
  source: source.optional().describe("How it was paid, or where income arrived. Leave out if not said"),
  splits: z
    .array(source.extend({ amount }))
    .max(5)
    .optional()
    .describe("Only when one purchase was paid from several accounts"),
  to: source.optional().describe("Only for transfers: where the money went"),
});

/** What the model sees back: enough to talk about, without raw paise. */
function summarise(entries: EntryView[]) {
  return entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    amount: e.amount,
    date: e.occurredOn,
    merchant: e.merchant,
    category: e.category,
    note: e.note,
    paid_with: e.sources.map((s) => [s.method, s.account].filter(Boolean).join(" ")),
    assumed: e.assumptions,
  }));
}

const summariseHoldings = (holdings: HoldingView[]) =>
  holdings.map((h) => ({
    id: h.id,
    type: h.type,
    name: h.name,
    detail: h.detail,
    invested: h.invested,
    value: h.value,
    gain: h.gain,
    matures: h.maturity && `${h.maturity.on}, ${h.maturity.amount ?? "face value"}`,
    price: h.priceLabel,
    assumed: h.assumptions,
  }));

const frequency = z.enum(["monthly", "quarterly", "half_yearly", "yearly", "at_maturity"]);
const holding = z.object({
  type: z.enum(HOLDING_TYPES),
  name: z.string().max(120).describe("Bank for an FD, else the company, scheme or issuer"),
  platform: z.string().max(60).optional().describe("App or broker, only if said"),
  amount: amount.optional().describe("Total paid or deposited, as said"),
  units: z.string().max(20).optional().describe('Shares, fund units or bonds, digits only: "10"'),
  price: z.string().max(20).optional().describe("Price paid for one, or the NAV, digits only"),
  date: date.optional().describe("Purchase or start date. Leave out if not said"),
  fund_type: z.enum(["equity", "debt"]).optional().describe("Mutual funds only, if known"),
  sip: z.boolean().optional(),
  rate: z.string().max(8).optional().describe('Yearly FD interest or bond coupon in percent: "7.25"'),
  payout: frequency.optional().describe("When interest is paid out. at_maturity means it stays in"),
  compounding: frequency.optional().describe("FDs only, if said"),
  matures_on: date.optional(),
  tenure: z
    .object({ value: z.number().int().min(1), unit: z.enum(["days", "months", "years"]) })
    .optional()
    .describe("FD or bond length as said, when no maturity date is given"),
  face_value: z.string().max(20).optional().describe("Bonds only, for one bond"),
  current_price: z.string().max(20).optional().describe("Today's price for one, only if said"),
});

const detailShape = Object.fromEntries(
  Object.keys(TAX_DETAILS).map((key) => [key, amount.optional()]),
) as Record<TaxDetail, z.ZodOptional<typeof amount>>;

function tool<S extends z.ZodObject>(
  description: string,
  input: S,
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<unknown>,
) {
  return {
    description,
    input,
    run: async (args: unknown, ctx: ToolContext) => run(input.parse(args), ctx),
  };
}

async function showPlan(ctx: ToolContext) {
  const plan = await getPlan(ctx.userId, ctx.today);
  if (plan.goals.length + plan.debts.length === 0) return { status: "no goals or debts recorded" };
  ctx.onCard({ type: "plan", plan });
  const { goals, debts, payoff, budget } = plan;
  return {
    goals: goals.map((g) => ({ name: g.name, target: g.target, saved: g.saved, by: g.due, save_each_month: g.monthly, reached: g.reached })),
    debts: debts.map((d) => ({ name: d.name, owed: d.balance, rate: d.rate, monthly: d.monthly, ends: d.clearBy ?? (d.cleared ? "cleared" : null) })),
    total_owed: plan.owed,
    extra_each_month: plan.extra,
    all_loans_end: payoff && { month: payoff.by, takes: payoff.months, interest_left: payoff.interest, interest_saved: payoff.saves, earlier_by: payoff.sooner },
    problem: plan.problem,
    needed_each_month: plan.needed,
    left_after_spending_each_month: budget?.spare ?? "unknown, no full month of income is recorded",
    short_by: budget?.short,
  };
}

const TOOLS = {
  add_transactions: tool(
    "Save expenses, income or transfers the user says have happened. Shows a card.",
    z.object({ entries: z.array(entry).min(1).max(20) }),
    async ({ entries }, ctx) => {
      const fresh = entries.filter((e) => !ctx.saved.has(JSON.stringify(e)));
      if (fresh.length === 0) return { status: "already saved, do not add again" };
      const added = await addTransactions({ ...ctx, entries: fresh });
      fresh.forEach((e) => ctx.saved.add(JSON.stringify(e)));
      ctx.onCard({ type: "entries", title: "added", entries: added });
      return { saved: summarise(added) };
    },
  ),
  list_recent_entries: tool(
    "List the latest saved entries with their ids. Does not show a card.",
    z.object({}),
    async (_args, ctx) => ({ entries: summarise(await recentEntries(ctx.userId)) }),
  ),
  edit_transaction: tool(
    "Change one saved entry. Send only the fields that change.",
    z.object({
      id: z.uuid().describe("From list_recent_entries"),
      kind: z.enum(["expense", "income"]).optional().describe("Only when money in was saved as money out, or the reverse"),
      amount: amount.optional(),
      date: date.optional(),
      merchant: z.string().max(120).optional(),
      category: category.optional(),
      note: z.string().max(280).optional(),
      source: source.optional(),
    }),
    async ({ id, ...patch }, ctx) => {
      const changed = await editTransaction(ctx.userId, id, patch, ctx.today);
      ctx.onCard({ type: "entries", title: "changed", entries: [changed] });
      return { changed: summarise([changed]) };
    },
  ),
  undo_last: tool(
    "Remove everything saved from the user's most recent money message.",
    z.object({}),
    async (_args, ctx) => {
      const { entries, holdings } = await undoLast(ctx.userId);
      if (entries.length + holdings === 0) return { status: "there was nothing to undo" };
      if (entries.length > 0) ctx.onCard({ type: "entries", title: "undone", entries });
      return { removed: summarise(entries), investments_removed: holdings };
    },
  ),
  query_spending: tool(
    "Total spending and its split by category for a period. Shows a chart. Use a period, or from and to.",
    z.object({
      period: z.enum(PERIODS).optional(),
      from: date.optional(),
      to: date.optional(),
      category: z.enum(EXPENSE_CATEGORIES).optional(),
    }),
    async (args, ctx) => {
      const spending = await querySpending(ctx.userId, args, ctx.today);
      if (spending.count === 0) return { status: "no spending recorded in this period" };
      ctx.onCard({ type: "spending", spending });
      return {
        period: spending.periodLabel,
        total: spending.total,
        entries: spending.count,
        by_category: spending.categories.map((c) => `${c.label}: ${c.amount} (${c.share}%)`),
      };
    },
  ),
  query_income: tool(
    "Total income and its split by source for a period. Shows a chart. Use a period, or from and to. For income set against spending, or what was saved, use draw_chart instead.",
    z.object({ period: z.enum(PERIODS).optional(), from: date.optional(), to: date.optional() }),
    async (args, ctx) => {
      const income = await queryIncome(ctx.userId, args, ctx.today);
      if (income.count === 0) return { status: "no income recorded in this period" };
      ctx.onCard({ type: "spending", spending: income });
      return {
        period: income.periodLabel,
        total: income.total,
        by_source: income.categories.map((c) => `${c.label}: ${c.amount} (${c.share}%)`),
      };
    },
  ),
  draw_chart: tool(
    "Draw a chart made for the question, from the user's own entries. Use it for change over time, what was saved, habits, comparing periods or categories, places, or ways of paying.",
    z.object({
      show: z.enum(["spending", "income", "both"]).describe("both sets money in beside money out"),
      by: z.enum(SPLITS).describe("month, week or day: how it changed over time. weekday: which day of the week. place: which shops. category: ranks, and the usual choice with compare"),
      categories: z.array(category).max(4).optional().describe("Only the ones asked about. Two or more get a chart each"),
      last_months: z.number().int().min(1).max(12).optional().describe('Counts this month. "Last few months" is 6'),
      period: z.enum(PERIODS).optional(),
      from: date.optional(),
      to: date.optional(),
      compare: z.boolean().optional().describe("true only when the question sets one period against the one before it, never to compare categories with each other. For this month against last month, use period this_month"),
    }),
    async (args, ctx) => {
      const chart = await getChart(ctx.userId, args, ctx.today);
      if (!chart) return { status: "nothing recorded for this. Say so" };
      ctx.onCard({ type: "chart", chart });
      return {
        chart: chart.title,
        period: chart.periodLabel,
        [chart.headline.label]: chart.headline.amount,
        facts: chart.facts.map((f) => `${f.label}: ${f.value}`),
        values: chart.panels.map((p) => ({
          of: p.label ?? undefined,
          total: p.total,
          average: p.average?.amount,
          points: p.points.map((q) => `${q.full}${q.partial ? " (not complete)" : ""}: ${q.marks.map((m) => (q.marks.length > 1 ? `${m.tone === "before" ? "before" : m.tone === "income" ? "in" : chart.form === "pairs" ? "now" : "out"} ${m.amount}` : m.amount)).join(", ")}`),
        })),
        note: chart.notes,
      };
    },
  ),
  add_holdings: tool(
    "Save investments the user has made or holds: FDs, shares, mutual funds, bonds. Shows a card.",
    z.object({ holdings: z.array(holding).min(1).max(10) }),
    async ({ holdings }, ctx) => {
      const fresh = holdings.filter((h) => !ctx.saved.has(JSON.stringify(h)));
      if (fresh.length === 0) return { status: "already saved, do not add again" };
      const added = await addHoldings({ ...ctx, items: fresh });
      fresh.forEach((h) => ctx.saved.add(JSON.stringify(h)));
      ctx.onCard({ type: "holdings", holdings: added });
      return { saved: summariseHoldings(added) };
    },
  ),
  get_portfolio: tool(
    "Everything the user has invested, with values, gains, mix and maturities. Shows a card.",
    z.object({}),
    async (_args, ctx) => {
      const portfolio = await getPortfolio(ctx.userId, ctx.today);
      if (portfolio.holdings.length === 0) return { status: "no investments recorded" };
      ctx.onCard({ type: "portfolio", portfolio });
      return { ...portfolio, holdings: summariseHoldings(portfolio.holdings) };
    },
  ),
  update_holding_price: tool(
    "Record today's price of a share, fund or bond, for one unit or for the whole holding.",
    z.object({
      id: z.uuid().describe("From get_portfolio"),
      price: z.string().max(20).optional().describe("For one unit, digits only"),
      total_value: amount.optional().describe("For the whole holding"),
    }),
    async ({ id, ...given }, ctx) => {
      const updated = await updatePrice(ctx.userId, id, given, ctx.today);
      ctx.onCard({ type: "holdings", holdings: [updated] });
      return { updated: summariseHoldings([updated]) };
    },
  ),
  compute_tax: tool(
    "The user's own income tax for Tax Year 2026-27 under both regimes, from their recorded data. Saves any details given. Shows a card.",
    z.object({
      details: z.object(detailShape).optional().describe("Yearly amounts the user stated, as said"),
      age: z.enum(["under_60", "60_to_79", "80_plus"]).optional(),
      parents_senior: z.boolean().optional().describe("Whether the parents insured are 60 or above"),
    }),
    async ({ details, age, parents_senior }, ctx) => {
      if (details || age || parents_senior !== undefined) {
        await saveTaxDetails(ctx.userId, { details: details ?? {}, age, parentsSenior: parents_senior });
      }
      const tax = await getTax(ctx.userId, ctx.today);
      if (!tax) return { status: "No income is recorded this tax year. Ask for their yearly income." };
      ctx.onCard({ type: "tax", tax });
      const cheaper = tax.better === "old" ? "old" : "new";
      return {
        tax_to_pay: tax[cheaper].total,
        cheaper_regime: tax.better,
        saves: tax.difference,
        ...tax,
        better: undefined,
        difference: undefined,
        sources: undefined, some_rules_unverified: tax.sources.some((s) => !s.verified),
      };
    },
  ),
  load_tax_skill: tool(
    `Read the rules on one tax topic before explaining it.\n${TAX_SKILLS.map((s) => `${s.name}: ${s.about}`).join("\n")}`,
    z.object({ name: z.enum(TAX_SKILLS.map((s) => s.name) as [string, ...string[]]) }),
    async ({ name }) => ({ skill: await loadTaxSkill(name) }),
  ),
  check_sales_pitch: tool(
    "Check what a bank, agent or caller tried to sell the user. Shows a card with what stood out and what to ask them.",
    z.object({ what_they_said: z.string().min(1).max(4000).describe("The user's own words about the call, copied in full") }),
    async ({ what_they_said }, ctx) => {
      const pitch = await checkPitch(what_they_said, ctx.language);
      ctx.onCard({ type: "pitch", pitch });
      return { stood_out: pitch.signs.map((s) => s.finding), warning: pitch.alarm };
    },
  ),
  save_goals: tool(
    "Save or change things the user wants to save up for. A goal with the same name is changed, so send only what changed. Shows a card.",
    z.object({
      goals: z
        .array(
          z.object({
            name: z.string().max(60).describe('Short, e.g. "New bike"'),
            target: amount.optional().describe("What it costs in all, as said"),
            saved: amount.optional().describe("Already saved for it, only if said"),
            due: date.optional().describe("By when, if a date was said"),
            in_months: z.number().int().min(1).max(600).optional().describe("By when, if a length of time was said"),
          }),
        )
        .min(1)
        .max(5),
    }),
    async ({ goals }, ctx) => {
      for (const goal of goals) await saveGoal(ctx.userId, goal, ctx.today);
      return showPlan(ctx);
    },
  ),
  save_debts: tool(
    "Save or change loans and card balances the user still owes. A debt with the same name is changed, so send only what changed. Shows a card.",
    z.object({
      debts: z
        .array(
          z.object({
            name: z.string().max(60).describe('Short, e.g. "Car loan"'),
            balance: amount.optional().describe('Still owed, as said. "0" once it is fully paid'),
            rate: z.string().max(8).optional().describe('Yearly interest in percent: "10.5". "0" if none'),
            monthly: amount.optional().describe("EMI or usual payment each month, as said"),
          }),
        )
        .min(1)
        .max(5),
    }),
    async ({ debts }, ctx) => {
      for (const debt of debts) await saveDebt(ctx.userId, debt);
      return showPlan(ctx);
    },
  ),
  get_plan: tool(
    "The user's goals and debts: what to save each month, when loans end and what paying extra saves. Shows a card.",
    z.object({
      extra_per_month: amount.optional().describe("Extra towards loans each month, only if the user gives it"),
      order: z.enum(ORDERS).optional().describe("Which loan gets the extra first, only if the user chooses"),
    }),
    async ({ extra_per_month, order }, ctx) => {
      await saveDebtPlan(ctx.userId, { extra: extra_per_month, order });
      return showPlan(ctx);
    },
  ),
  prepare_bank_call: tool(
    "Get a phone call to a bank, insurer, lender, fund house or broker ready, to ask something for the user. Shows a card with a button that starts it. Use it when the user wants someone called, or wants help with a call they dread.",
    z.object({
      institution: z.string().max(60).describe('Who to call, e.g. "HDFC Bank"'),
      about: z.string().max(120).describe('In English, a few words, e.g. "Closing a fixed deposit early"'),
      questions: z.string().max(700).describe("In English: what to find out and every fact the user gave for the call. Never add a fact they did not give"),
      user_name: z.string().max(40).optional().describe("Only if the user said their name"),
      language: z.enum(CALL_LANGUAGES).optional().describe("The language to speak on the call, if the user asked for one"),
    }),
    async ({ institution, about, questions, user_name, language }, ctx) => {
      if (!callsReady()) return { status: "Calls are not set up on this site yet. Say so." };
      const details = redact(questions);
      ctx.onCard({ type: "call", call: { institution, about, details, name: user_name ?? "", language: language ?? "Hindi", caller: callerId(ctx.userId) } });
      return { status: "The call is ready on the card but has not been made. The user taps Start the call. For now it runs in the browser, with the user or someone beside them speaking for the bank." };
    },
  ),
  get_family_summary: tool(
    "This month's combined income and spending and total investments for the user's family, by member. Shows a card.",
    z.object({}),
    async (_args, ctx) => {
      const family = await getFamily(ctx.userId, ctx.today);
      if (!family) return { status: "The user is not in a family. They can create one on the Family page." };
      ctx.onCard({ type: "family", family });
      return {
        ...family,
        members: family.members.map((m) => ({ name: m.name, is_user: m.isYou, invested: m.invested, income: m.income, spent: m.spent })),
      };
    },
  ),
};

/** These change the book. Words from a connected app must never set them off. */
const CHANGES_BOOK = new Set<string>([
  "add_transactions", "edit_transaction", "undo_last", "add_holdings", "update_holding_price", "save_goals", "save_debts",
]);

export const TOOL_SPECS: ToolSpec[] = Object.entries(TOOLS).map(([name, t]) => {
  const parameters = z.toJSONSchema(t.input) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: "function", function: { name, description: t.description, parameters } };
});

/** Runs a tool and always returns text for the model, including for bad input. */
export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<string> {
  const app = ctx.apps?.get(name);
  if (!app && !Object.hasOwn(TOOLS, name)) return JSON.stringify({ error: `There is no tool "${name}".` });
  let args: unknown;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return JSON.stringify({ error: "The arguments were not valid JSON." });
  }
  if (ctx.readApp && CHANGES_BOOK.has(name)) {
    return JSON.stringify({ error: "Nothing was saved. This came from a connected app, so tell the user what you would add and ask them to say yes first." });
  }
  try {
    if (app) {
      ctx.readApp = true;
      return JSON.stringify(await app.run(z.record(z.string(), z.unknown()).parse(args), ctx));
    }
    return JSON.stringify(await TOOLS[name as keyof typeof TOOLS].run(args, ctx));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return JSON.stringify({ error: z.prettifyError(error) });
    }
    if (error instanceof InputError) return JSON.stringify({ error: error.message });
    console.error(`tool ${name} failed`, error instanceof Error ? error.name : "unknown");
    return JSON.stringify({ error: "This could not be done because of a server problem. Nothing was saved." });
  }
}
