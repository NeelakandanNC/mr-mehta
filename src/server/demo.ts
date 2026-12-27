import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { addDays, addMonths, todayIST } from "@/lib/date";
import { createFamily, createInvite, joinFamily } from "./family";
import { addHoldings, type NewHolding } from "./holdings";
import { saveDebt, saveDebtPlan, saveGoal } from "./plan";
import { addTransactions, recentEntries, type NewEntry } from "./transactions";

/** Invented data for guests. No real people, accounts, companies or shops. */
type Sample = Omit<NewEntry, "date">;
const bank = { method: "net_banking", account_name: "Demo Bank" } as const;
const upi = { method: "upi" } as const;

/** Repeats every month: day of the month, then the entry. Amounts vary by month. */
const MONTHLY: [day: number, amounts: string[], entry: Omit<Sample, "amount">][] = [
  [1, ["85000"], { kind: "income", category: "salary", merchant: "Demo Employer", source: bank }],
  [2, ["22000"], { kind: "expense", category: "rent", note: "House rent", source: bank }],
  [4, ["4120", "3850", "4460", "3980"], { kind: "expense", category: "groceries", note: "Monthly provisions", source: upi }],
  [6, ["1500", "2100", "1800"], { kind: "expense", category: "fuel", note: "Petrol", source: { method: "cash" } }],
  [8, ["1240", "1610", "1980", "1420"], { kind: "expense", category: "bills", note: "Electricity", source: upi }],
  [9, ["999"], { kind: "expense", category: "bills", note: "Broadband", source: upi }],
  [13, ["780", "1240", "960"], { kind: "expense", category: "food", note: "Family lunch", source: upi }],
  [16, ["2300", "5400", "1200", "3100"], { kind: "expense", category: "shopping", note: "Clothes and home", source: { method: "credit_card", account_name: "Demo Card" } }],
  [21, ["499", "850"], { kind: "expense", category: "entertainment", note: "Movie", source: upi }],
];

/** Happened once: days ago, then the entry. */
const ONCE: [daysAgo: number, entry: Sample][] = [
  [52, { kind: "income", amount: "18000", category: "freelance", merchant: "Demo Studio", source: bank }],
  [33, { kind: "transfer", amount: "5400", note: "Card bill", source: bank, to: { method: "credit_card" } }],
  [15, { kind: "expense", amount: "2300", category: "health", note: "Dentist", source: { method: "debit_card" } }],
  [10, { kind: "income", amount: "12000", category: "freelance", merchant: "Demo Studio", source: bank }],
  [9, { kind: "transfer", amount: "3000", note: "ATM withdrawal", source: { method: "debit_card" }, to: { method: "cash" } }],
  [3, { kind: "expense", amount: "350", category: "transport", note: "Auto rides", source: { method: "cash" } }],
  [1, { kind: "expense", amount: "220", category: "food", note: "Tiffin", source: upi }],
];

const HOLDINGS: (Omit<NewHolding, "date"> & { monthsAgo: number })[] = [
  { monthsAgo: 14, type: "fd", name: "Demo Bank", amount: "300000", rate: "7.1", tenure: { value: 2, unit: "years" } },
  { monthsAgo: 10, type: "fd", name: "Sample Co-op Bank", amount: "150000", rate: "7.5", tenure: { value: 1, unit: "years" } },
  { monthsAgo: 20, type: "mutual_fund", name: "Demo Index Fund", units: "1450.5", price: "82.4", current_price: "104.75", fund_type: "equity", sip: true },
  { monthsAgo: 4, type: "mutual_fund", name: "Demo Index Fund", units: "310.25", price: "98.6", fund_type: "equity", sip: true },
  { monthsAgo: 15, type: "equity", name: "Demo Steel Ltd", units: "60", price: "1420", current_price: "1385", platform: "Demo Broker" },
  { monthsAgo: 9, type: "bond", name: "Demo Infra Bond", units: "50", price: "990", rate: "8.2", tenure: { value: 5, unit: "years" } },
];

async function seedMoney(userId: string, today: string, scale: "main" | "second") {
  const monthly = Array.from({ length: 6 }, (_, n) => 5 - n).flatMap((ago) => {
    const month = addMonths(`${today.slice(0, 7)}-01`, -ago);
    return MONTHLY.filter(([, , e]) => scale === "main" || ["salary", "groceries", "health"].includes(e.category!)).map(
      ([day, amounts, entry]) => ({
        ...entry,
        amount: scale === "second" && entry.kind === "income" ? "62000" : amounts[ago % amounts.length],
        date: addDays(month, day - 1),
      }),
    );
  });
  const once = scale === "main" ? ONCE.map(([ago, entry]) => ({ ...entry, date: addDays(today, -ago) })) : [];
  await addTransactions({
    userId,
    batchId: randomUUID(),
    // Without this, "undo that" on an empty chat would remove every sample.
    batchPerEntry: true,
    entryMethod: "text",
    entries: [...monthly, ...once].filter((e) => e.date <= today).sort((a, b) => a.date.localeCompare(b.date)),
    today,
  });
}

async function seedHoldings(userId: string, today: string, items: typeof HOLDINGS) {
  // One at a time, so each keeps its own batch.
  for (const { monthsAgo, ...item } of items) {
    await addHoldings({
      userId, batchId: randomUUID(), entryMethod: "text", today,
      items: [{ ...item, date: addMonths(today, -monthsAgo) }],
    });
  }
}

async function seedPlan(userId: string, today: string) {
  await saveGoal(userId, { name: "Emergency fund", target: "3 lakh", saved: "1.2 lakh", in_months: 18 }, today);
  await saveGoal(userId, { name: "Goa trip", target: "80000", saved: "35000", in_months: 6 }, today);
  await saveDebt(userId, { name: "Bike loan", balance: "62000", rate: "11.5", monthly: "3400" });
  await saveDebt(userId, { name: "Credit card", balance: "28000", rate: "42", monthly: "2500" });
  await saveDebtPlan(userId, { extra: "3000" });
}

/** A made-up relative, so guests can see the family page working. */
async function seedFamily(userId: string, today: string) {
  const relative = randomUUID();
  await getDb().execute(sql`insert into auth.users (id, is_anonymous) values (${relative}, true)`);
  await Promise.all([
    seedMoney(relative, today, "second"),
    seedHoldings(relative, today, [
      { monthsAgo: 8, type: "fd", name: "Demo Bank", amount: "200000", rate: "7", tenure: { value: 3, unit: "years" } },
    ]),
  ]);
  await createFamily(userId, "Our family", "Guest");
  await joinFamily(relative, await createInvite(userId), "Meena (sample)", "full");
}

export async function seedDemo(userId: string): Promise<void> {
  if ((await recentEntries(userId, 1)).length > 0) return;
  const today = todayIST();
  await seedMoney(userId, today, "main");
  await seedHoldings(userId, today, HOLDINGS);
  await seedPlan(userId, today);
  await seedFamily(userId, today).catch(() => console.error("could not add the sample family"));
}
