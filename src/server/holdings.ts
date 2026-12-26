import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db";
import { holdingLots, holdings } from "@/db/schema";
import type { HoldingView, PortfolioView } from "@/lib/cards";
import { addDays, addMonths, daysBetween, friendlyDate, isRealDate, todayIST } from "@/lib/date";
import { depositValue, interestBetween, type Deposit, type Frequency } from "@/lib/money/deposit";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";
import { costOf, formatE4, formatRate, parseE4, parseRateBps, priceFrom, unitsFrom } from "@/lib/money/units";
import { share } from "./spending";
import { InputError } from "./transactions";

export const HOLDING_TYPES = ["fd", "equity", "mutual_fund", "bond"] as const;
export type HoldingType = (typeof HOLDING_TYPES)[number];
export const TYPE_LABEL: Record<HoldingType, string> = {
  fd: "Fixed deposits",
  equity: "Shares",
  mutual_fund: "Mutual funds",
  bond: "Bonds",
};
const FREQUENCY_LABEL: Record<Frequency, string> = {
  monthly: "monthly",
  quarterly: "quarterly",
  half_yearly: "half-yearly",
  yearly: "yearly",
  at_maturity: "at maturity",
};

export type NewHolding = {
  type: HoldingType;
  name: string;
  platform?: string;
  amount?: string;
  units?: string;
  price?: string;
  date?: string;
  fund_type?: "equity" | "debt";
  sip?: boolean;
  rate?: string;
  payout?: Frequency;
  compounding?: Frequency;
  matures_on?: string;
  tenure?: { value: number; unit: "days" | "months" | "years" };
  face_value?: string;
  current_price?: string;
};

function amountOf(input: string): bigint {
  const parsed = parseAmount(input);
  if (!parsed.ok) throw new InputError(parsed.error);
  return parsed.paise;
}
function e4Of(input: string, what: string): bigint {
  const value = parseE4(input);
  if (!value) throw new InputError(`"${input}" is not a valid ${what}. Use digits, like "12.5".`);
  return value;
}
const need = (what: string) => new InputError(`Missing: ${what}. Ask the user for it.`);

function maturity(h: NewHolding, start: string): string | null {
  if (h.matures_on) {
    if (!isRealDate(h.matures_on)) throw new InputError("The maturity date must be a real date, YYYY-MM-DD.");
    if (h.matures_on <= start) throw new InputError("The maturity date must be after the start date.");
    return h.matures_on;
  }
  if (!h.tenure) return null;
  const { value, unit } = h.tenure;
  if (!Number.isInteger(value) || value < 1 || value > 20000) throw new InputError("The tenure is not a sensible length.");
  return unit === "days" ? addDays(start, value) : addMonths(start, unit === "years" ? value * 12 : value);
}

/** Works out the cost and units of one purchase from whatever was said. */
function purchase(h: NewHolding): { costPaise: bigint; unitsE4: bigint | null } {
  const units = h.units ? e4Of(h.units, "number of units") : null;
  const price = h.price ? e4Of(h.price, "price") : null;
  const amount = h.amount ? amountOf(h.amount) : null;
  if (h.type === "fd") {
    if (!amount) throw need("the amount deposited");
    return { costPaise: amount, unitsE4: null };
  }
  if (units && price) return { costPaise: costOf(units, price), unitsE4: units };
  if (units && amount) return { costPaise: amount, unitsE4: units };
  if (amount && price) return { costPaise: amount, unitsE4: unitsFrom(amount, price) };
  if (h.type === "mutual_fund" && amount) return { costPaise: amount, unitsE4: null };
  if (!units) throw need(h.type === "equity" ? "how many shares" : "how many units");
  throw need("the price paid for each, or the total paid");
}

export async function addHoldings(input: {
  userId: string;
  batchId: string;
  entryMethod: "voice" | "text" | "file";
  items: NewHolding[];
  today?: string;
}): Promise<HoldingView[]> {
  const { userId, batchId, entryMethod } = input;
  const today = input.today ?? todayIST();
  const ids = await getDb().transaction(async (tx) => {
    const saved: string[] = [];
    for (const item of input.items) saved.push(await addOne(tx, item));
    return saved;
  });
  const portfolio = await getPortfolio(userId, today);
  return portfolio.holdings.filter((h) => ids.includes(h.id));

  async function addOne(tx: Tx, h: NewHolding): Promise<string> {
    const name = h.name.trim().slice(0, 120);
    if (!name) throw need(h.type === "fd" ? "the bank" : "its name");
    const assumptions: string[] = [];
    if (h.date && (!isRealDate(h.date) || h.date > today)) {
      throw new InputError("The purchase date must be a real date that is not in the future.");
    }
    const boughtOn = h.date ?? today;
    if (!h.date) assumptions.push(h.type === "fd" ? "Started today" : "Bought today");
    const { costPaise, unitsE4 } = purchase(h);

    let rateBps: number | null = null;
    if (h.rate) {
      rateBps = parseRateBps(h.rate);
      if (!rateBps) throw new InputError(`"${h.rate}" is not a yearly rate between 0 and 30%.`);
    }
    const maturesOn = maturity(h, boughtOn);
    if (h.type === "fd") {
      if (!rateBps) throw need("the yearly interest rate");
      if (!maturesOn) throw need("the maturity date or how long it is for");
      if (!h.payout && !h.compounding) assumptions.push("Interest stays in and compounds quarterly");
    }
    if (h.type === "mutual_fund" && !h.fund_type) assumptions.push("Counted as an equity fund");
    if (h.type === "bond" && !h.face_value) assumptions.push("Face value ₹1,000 each");
    if (h.type === "bond") assumptions.push("Counted as listed on an exchange");

    const platform = h.platform?.trim().slice(0, 60) || null;
    const priceE4 = h.current_price ? e4Of(h.current_price, "price") : null;
    let holdingId: string | undefined;
    if (h.type !== "fd") {
      const same = await tx
        .select({ id: holdings.id, platform: holdings.platform })
        .from(holdings)
        .where(and(eq(holdings.userId, userId), eq(holdings.type, h.type), sql`lower(${holdings.name}) = ${name.toLowerCase()}`));
      const match = platform
        ? same.filter((s) => s.platform?.toLowerCase() === platform.toLowerCase())
        : same;
      if (match.length === 1) holdingId = match[0].id;
    }
    if (!holdingId) {
      const [row] = await tx
        .insert(holdings)
        .values({
          userId,
          type: h.type,
          name,
          platform,
          fundType: h.type === "mutual_fund" ? (h.fund_type ?? "equity") : null,
          rateBps,
          maturesOn,
          payout: h.type === "fd" ? (h.payout ?? "at_maturity") : h.type === "bond" ? (h.payout ?? "yearly") : null,
          compounding: h.type === "fd" ? (h.compounding ?? "quarterly") : null,
          facePaise: h.type === "bond" ? (h.face_value ? amountOf(h.face_value) : 100000n) : null,
        })
        .returning({ id: holdings.id });
      holdingId = row.id;
    }
    if (priceE4) {
      await tx
        .update(holdings)
        .set({ priceE4, priceAsOf: today })
        .where(and(eq(holdings.id, holdingId), eq(holdings.userId, userId)));
    }
    await tx.insert(holdingLots).values({
      holdingId, userId, batchId, unitsE4, costPaise, boughtOn, isSip: h.sip ?? false, entryMethod, assumptions,
    });
    return holdingId;
  }
}

/** Records today's price, given per unit or as the value of the whole holding. */
export async function updatePrice(
  userId: string,
  id: string,
  given: { price?: string; total_value?: string },
  today = todayIST(),
): Promise<HoldingView> {
  const [own] = (await loadHoldings(userId, today)).filter((h) => h.row.id === id);
  if (!own) throw new InputError("That holding was not found.");
  if (own.row.type === "fd") throw new InputError("An FD's value is worked out from its rate.");
  let priceE4: bigint;
  if (given.price) priceE4 = e4Of(given.price, "price");
  else if (given.total_value) {
    if (!own.unitsE4) throw need("how many units are held");
    priceE4 = priceFrom(amountOf(given.total_value), own.unitsE4);
  } else throw need("the current price or total value");
  await getDb()
    .update(holdings)
    .set({ priceE4, priceAsOf: today })
    .where(and(eq(holdings.id, id), eq(holdings.userId, userId)));
  const portfolio = await getPortfolio(userId, today);
  return portfolio.holdings.find((h) => h.id === id)!;
}

/** Hides a whole holding, or only the purchases from one message. */
export async function removeLots(userId: string, target: { holdingId: string } | { batchId: string }): Promise<number> {
  const rows = await getDb()
    .update(holdingLots)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(holdingLots.userId, userId),
        isNull(holdingLots.deletedAt),
        "holdingId" in target ? eq(holdingLots.holdingId, target.holdingId) : eq(holdingLots.batchId, target.batchId),
      ),
    )
    .returning({ id: holdingLots.id });
  return rows.length;
}

/** Holdings with their live purchases, and values worked out in paise. */
export async function loadHoldings(userId: string, today = todayIST()) {
  const db = getDb();
  const lots = await db
    .select()
    .from(holdingLots)
    .where(and(eq(holdingLots.userId, userId), isNull(holdingLots.deletedAt)))
    .orderBy(asc(holdingLots.boughtOn), asc(holdingLots.createdAt));
  if (lots.length === 0) return [];
  const rows = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.userId, userId), inArray(holdings.id, [...new Set(lots.map((l) => l.holdingId))])));

  return rows.map((row) => {
    const own = lots.filter((l) => l.holdingId === row.id);
    const cost = own.reduce((sum, l) => sum + l.costPaise, 0n);
    const allUnits = own.every((l) => l.unitsE4 !== null);
    const unitsE4 = allUnits ? own.reduce((sum, l) => sum + l.unitsE4!, 0n) : null;
    const deposit: Deposit | null =
      row.type === "fd"
        ? {
            principal: cost,
            rateBps: row.rateBps!,
            startOn: own[0].boughtOn,
            maturesOn: row.maturesOn!,
            payout: row.payout!,
            compounding: row.compounding!,
          }
        : null;
    const coupon: Deposit | null =
      row.type === "bond" && row.rateBps && unitsE4
        ? {
            principal: (row.facePaise! * unitsE4) / 10000n,
            rateBps: row.rateBps,
            startOn: own[0].boughtOn,
            maturesOn: row.maturesOn ?? "9999-12-31",
            payout: "yearly",
            compounding: "yearly",
          }
        : null;
    const priced = row.priceE4 !== null && unitsE4 !== null;
    const value = deposit ? depositValue(deposit, today) : priced ? costOf(unitsE4!, row.priceE4!) : cost;
    return { row, lots: own, cost, unitsE4, value, atCost: !deposit && !priced, earns: deposit ?? coupon, deposit };
  });
}

/** FD and bond interest for a period, by bank or issuer. */
export async function interestByPayer(userId: string, from: string, to: string, today = todayIST()) {
  const totals = new Map<string, { name: string; type: HoldingType; paise: bigint }>();
  for (const h of await loadHoldings(userId, today)) {
    if (!h.earns) continue;
    const key = `${h.row.type}:${h.row.name.toLowerCase()}`;
    const entry = totals.get(key) ?? { name: h.row.name, type: h.row.type, paise: 0n };
    entry.paise += interestBetween(h.earns, from, to);
    totals.set(key, entry);
  }
  return [...totals.values()].filter((t) => t.paise > 0n);
}

export async function getPortfolio(userId: string, today = todayIST()): Promise<PortfolioView> {
  const all = (await loadHoldings(userId, today)).sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));
  const value = all.reduce((sum, h) => sum + h.value, 0n);
  const invested = all.reduce((sum, h) => sum + h.cost, 0n);
  const signed = (paise: bigint) => `${paise > 0n ? "+" : ""}${formatINR(paise)}`;

  const views = all.map((h): HoldingView => {
    const { row } = h;
    const isDebtFund = row.type === "mutual_fund" && row.fundType === "debt";
    const details = {
      fd: [row.rateBps && `${formatRate(row.rateBps)} a year`, row.payout !== "at_maturity" && `paid ${FREQUENCY_LABEL[row.payout!]}`],
      equity: [h.unitsE4 && `${formatE4(h.unitsE4)} shares`],
      mutual_fund: [row.fundType === "debt" ? "Debt fund" : "Equity fund", h.unitsE4 && `${formatE4(h.unitsE4)} units`],
      bond: [h.unitsE4 && `${formatE4(h.unitsE4)} bonds`, row.rateBps && `${formatRate(row.rateBps)} coupon`],
    }[row.type];
    const gain = h.value - h.cost;
    const total = row.maturesOn ? daysBetween(h.lots[0].boughtOn, row.maturesOn) : 0;
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      platform: row.platform,
      detail: details.filter(Boolean).join(", "),
      invested: formatINR(h.cost),
      value: formatINR(h.value),
      gain: h.atCost ? null : signed(gain),
      gainPercent: h.atCost ? null : `${gain < 0n ? "-" : ""}${share(gain < 0n ? -gain : gain, h.cost)}%`,
      loss: gain < 0n,
      priceLabel: h.atCost
        ? "At cost. Tell me the current price to see the gain."
        : row.priceAsOf
          ? `Price from ${friendlyDate(row.priceAsOf, today).toLowerCase()}`
          : null,
      maturity: row.maturesOn
        ? {
            on: friendlyDate(row.maturesOn, today),
            daysLeft: Math.max(0, daysBetween(today, row.maturesOn)),
            amount: h.deposit ? formatINR(depositValue(h.deposit, row.maturesOn)) : null,
            progress: total > 0 ? Math.min(100, Math.max(0, Math.round((daysBetween(h.lots[0].boughtOn, today) / total) * 100))) : 100,
          }
        : null,
      lots: h.lots.map((l) => ({
        id: l.id,
        date: friendlyDate(l.boughtOn, today),
        units: l.unitsE4 ? formatE4(l.unitsE4) : null,
        cost: formatINR(l.costPaise),
        term:
          // Section 76: debt funds bought since April 2023 have no long term.
          row.type === "fd" || (isDebtFund && l.boughtOn >= "2023-04-01")
            ? null
            : // Section 2(101): 12 months when listed or an equity fund, else 24.
              today > addMonths(l.boughtOn, isDebtFund ? 24 : 12)
              ? "Long term"
              : "Short term",
      })),
      assumptions: [...new Set(h.lots.flatMap((l) => l.assumptions))],
    };
  });

  const mix = HOLDING_TYPES.map((type) => {
    const paise = all.filter((h) => h.row.type === type).reduce((sum, h) => sum + h.value, 0n);
    return { type, label: TYPE_LABEL[type], amount: formatINR(paise), share: share(paise, value), paise };
  })
    .filter((m) => m.paise > 0n)
    .map(({ type, label, amount, share }) => ({ type, label, amount, share }));

  const notes: string[] = [];
  const top = all[0];
  if (all.length > 1 && top.value * 100n > value * 40n) {
    notes.push(`${top.row.name} is ${share(top.value, value)}% of everything you have invested.`);
  }
  return {
    value: formatINR(value),
    invested: formatINR(invested),
    gain: signed(value - invested),
    gainPercent: `${value < invested ? "-" : ""}${share(value < invested ? invested - value : value - invested, invested)}%`,
    loss: value < invested,
    someAtCost: all.some((h) => h.atCost),
    mix,
    holdings: views,
    notes,
  };
}
