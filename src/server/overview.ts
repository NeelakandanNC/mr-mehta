import "server-only";
import type { Overview } from "@/lib/cards";
import { addMonths, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { getFamily } from "./family";
import { getPortfolio } from "./holdings";
import { listConnections } from "./mcp/connections";
import { canConnect } from "./mcp/vault";
import { getPlan } from "./plan";
import { ownProfile } from "./profile";
import { monthFlow, monthlyTotals, queryIncome, querySpending, spendingCalendar } from "./spending";
import { getTax } from "./tax";
import { InputError, recentEntries } from "./transactions";

/** Compares this month so far with the same days of last month. */
async function spendingChange(userId: string, today: string, now: bigint): Promise<string | null> {
  const to = addMonths(today, -1);
  const before = await querySpending(userId, { from: `${to.slice(0, 7)}-01`, to }, today);
  const last = BigInt(before.totalPaise);
  if (last === 0n) return null;
  if (last === now) return "The same as by this day last month";
  const gap = now > last ? now - last : last - now;
  return `${formatINR(gap)} ${now > last ? "more" : "less"} than by this day last month`;
}

export async function getOverview(userId: string, today = todayIST()): Promise<Overview> {
  const [spent, spentMonths, spentRecent, earned, year, earnedMonths, earnedRecent, portfolio, family, calendar, tax, plan, profile, apps] =
    await Promise.all([
      querySpending(userId, { period: "this_month" }, today),
      monthlyTotals(userId, "expense", today),
      recentEntries(userId, 8, "expense"),
      queryIncome(userId, { period: "this_month" }, today),
      queryIncome(userId, { period: "this_tax_year" }, today),
      monthlyTotals(userId, "income", today),
      recentEntries(userId, 8, "income"),
      getPortfolio(userId, today),
      getFamily(userId, today),
      spendingCalendar(userId, today),
      getTax(userId, today).then(
        (view) => ({ view, problem: null }),
        (error) => {
          if (error instanceof InputError) return { view: null, problem: error.message };
          throw error;
        },
      ),
      getPlan(userId, today),
      ownProfile(userId, today),
      listConnections(userId),
    ]);
  return {
    expense: {
      month: spent,
      months: spentMonths,
      change: await spendingChange(userId, today, BigInt(spent.totalPaise)),
      recent: spentRecent,
      calendar,
      flow: monthFlow(BigInt(earned.totalPaise), BigInt(spent.totalPaise)),
    },
    income: { month: earned, year, months: earnedMonths, recent: earnedRecent },
    portfolio,
    family,
    plan,
    profile,
    tax: tax.view,
    taxProblem: tax.problem,
    apps,
    canConnect: canConnect(),
  };
}
