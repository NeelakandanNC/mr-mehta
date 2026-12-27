import "server-only";
import { z } from "zod";
import type { Card, EntryView, HoldingView } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, METHODS } from "@/lib/categories";
import { PERIODS } from "@/lib/date";
import type { ToolSpec } from "@/server/sarvam/chat";
import { TAX_SKILLS, loadTaxSkill } from "@/tax/skills";
import { getFamily } from "@/server/family";
import { checkPitch } from "@/server/pitch";
import { addHoldings, getPortfolio, HOLDING_TYPES, updatePrice } from "@/server/holdings";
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
    "Total income and its split by source for a period. Shows a chart. Use a period, or from and to.",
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

export const TOOL_SPECS: ToolSpec[] = Object.entries(TOOLS).map(([name, t]) => {
  const parameters = z.toJSONSchema(t.input) as Record<string, unknown>;
  delete parameters.$schema;
  return { type: "function", function: { name, description: t.description, parameters } };
});

/** Runs a tool and always returns text for the model, including for bad input. */
export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<string> {
  if (!Object.hasOwn(TOOLS, name)) return JSON.stringify({ error: `There is no tool "${name}".` });
  let args: unknown;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return JSON.stringify({ error: "The arguments were not valid JSON." });
  }
  try {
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
