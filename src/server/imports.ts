import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { holdingLots, transactions } from "@/db/schema";
import type { Card, ReviewRow, ReviewView, RowType } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, label, type Method } from "@/lib/categories";
import { addDays, printedDate, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";
import { redact } from "@/lib/redact";
import { addHoldings, removeLots, type NewHolding } from "./holdings";
import { decide, type Answer, type Question } from "./sarvam/decide";
import type { ReadDocument } from "./sarvam/documents";
import { addTransactions, InputError, type NewEntry } from "./transactions";

const MAX_ROWS = 300;
/** Below this, the row is marked for the user to check. */
const SURE = 75;

/**
 * Reads an amount the way statements print it. "Cr" and "Dr" there mean credit
 * and debit, though in speech "cr" means crore, so they are removed first.
 */
export function printedAmount(text: string): bigint | null {
  const plain = text.replace(/\(?\b(cr|dr)\b\.?\)?/gi, "").replace(/^[\s(+-]+|[\s)+-]+$/g, "");
  if (!/\d/.test(plain)) return null;
  const parsed = parseAmount(plain);
  return parsed.ok && parsed.paise > 0n ? parsed.paise : null;
}

const OUT = {
  expense: "Money spent on goods, services, food, travel, rent, bills, fees or a gift",
  card_bill: "Paying a credit card bill",
  cash_withdrawal: "Taking cash out at an ATM or bank",
  own_transfer: "Moving money to the person's own other account or wallet",
  fd: "Opening a fixed deposit or recurring deposit",
  mutual_fund: "Buying mutual fund units or a SIP instalment",
  equity: "Buying company shares or adding money to a stock broker",
  bond: "Buying bonds, debentures or sovereign gold bonds",
};
const IN = {
  income: "Salary, freelance pay, rent, interest, dividend, cashback or a gift received",
  own_transfer: "Moving money in from the person's own other account, or paying in cash",
  refund: "Money back for an earlier purchase, or a payment towards a credit card bill",
  redemption: "Money from a matured deposit, or from selling shares, bonds or mutual fund units",
};
const DOCUMENTS = {
  bank_statement: "A bank account statement or passbook listing transactions",
  card_statement: "A credit card statement",
  payment: "A single payment: a UPI screenshot, shop bill or receipt",
  investment: "Proof of an investment: a deposit receipt, contract note or mutual fund statement",
};
const words = (keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, k === "other" ? "None of the others fits" : label(k)]));

const picked = (answer: Answer | undefined) =>
  answer?.type === "choice"
    ? { id: answer.choice, sure: Math.round((answer.probabilities[answer.choice] ?? 0) * 100) }
    : { id: "", sure: 0 };

/** "7.25% p.a." -> "7.25" */
const digits = (text: string) => text.replaceAll(",", "").match(/\d+(\.\d+)?/)?.[0] ?? "";

type Line = ReadDocument["rows"][number] & { paise: bigint; incoming: boolean };

/** Prism names the type of each line. Which way the money went is settled in code first. */
async function classify(doc: ReadDocument, lines: Line[]) {
  const CHUNK = 20;
  const chunks = Array.from({ length: Math.ceil(lines.length / CHUNK) }, (_, i) =>
    lines.slice(i * CHUNK, (i + 1) * CHUNK),
  );
  const isProof = (answer: Answer | undefined) => picked(answer).id === "investment";
  const describe = (l: Line) => ({ name: l.name, description: l.description, direction: l.incoming ? "money in" : "money out" });
  const [{ document }] = await Promise.all([
    decide(
      { issuer: doc.issuer, has_balance: Boolean(doc.closing_balance), rows: lines.slice(0, 8).map(describe) },
      { document: { type: "choice", instructions: "What kind of document are these rows from?", criteria: DOCUMENTS } },
    ),
  ]);
  const proof = isProof(document);
  const answers = await Promise.all(
    chunks.map((chunk) => {
      const questions: Record<string, Question> = {};
      chunk.forEach((line, i) => {
        // On a deposit receipt or contract note, the amount was invested whichever way it is printed.
        const incoming = line.incoming && !proof;
        questions[`type${i}`] = {
          type: "choice",
          instructions: `What is rows[${i}], "${redact(line.description || line.name)}"?`,
          criteria: incoming ? IN : OUT,
        };
        questions[`category${i}`] = {
          type: "choice",
          instructions: `Which category fits rows[${i}], "${redact(line.description || line.name)}"?`,
          criteria: words(incoming ? INCOME_CATEGORIES : EXPENSE_CATEGORIES),
        };
      });
      const state = { issuer: doc.issuer, rows: chunk.map((l) => ({ ...describe(l), name: redact(l.name), description: redact(l.description), rate: l.rate, matures_on: l.matures_on })) };
      return decide(state, questions);
    }),
  );
  return {
    isCard: picked(document).id === "card_statement",
    proof,
    rows: lines.map((_, i) => {
      const chunk = answers[Math.floor(i / CHUNK)];
      return { type: picked(chunk[`type${i % CHUNK}`]), category: picked(chunk[`category${i % CHUNK}`]).id };
    }),
  };
}

/** Read from the narration. A lone bill may not say, so that stays open. */
function paidBy(line: Line, isCard: boolean, listed: boolean): Method | null {
  const text = `${line.name} ${line.description}`;
  if (isCard) return "credit_card";
  if (/\b(upi|gpay|google pay|phonepe|bhim)\b/i.test(text)) return "upi";
  if (/\b(pos|debit card)\b/i.test(text)) return "debit_card";
  return listed ? "net_banking" : null;
}

/** Marks lines already in the book: the same amount within two days. */
async function alreadySaved(userId: string, lines: Line[], today: string): Promise<Set<number>> {
  const dated = lines.map((l) => l.date || today);
  const sorted = [...dated].sort();
  const amounts = [...new Set(lines.map((l) => l.paise))];
  const [from, to] = [addDays(sorted[0], -2), addDays(sorted.at(-1)!, 2)];
  const db = getDb();
  const [entries, lots] = await Promise.all([
    db
      .select({ paise: transactions.amountPaise, on: transactions.occurredOn, kind: transactions.kind })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt), inArray(transactions.amountPaise, amounts), gte(transactions.occurredOn, from), lte(transactions.occurredOn, to))),
    db
      .select({ paise: holdingLots.costPaise, on: holdingLots.boughtOn })
      .from(holdingLots)
      .where(and(eq(holdingLots.userId, userId), isNull(holdingLots.deletedAt), inArray(holdingLots.costPaise, amounts), gte(holdingLots.boughtOn, from), lte(holdingLots.boughtOn, to))),
  ]);
  const seen = [...entries, ...lots.map((l) => ({ ...l, kind: "investment" as const }))];
  const found = new Set<number>();
  lines.forEach((line, i) => {
    const near = seen.some(
      (s) =>
        s.paise === line.paise &&
        s.on >= addDays(dated[i], -2) &&
        s.on <= addDays(dated[i], 2) &&
        s.kind !== (line.incoming ? "expense" : "income"),
    );
    if (near) found.add(i);
  });
  return found;
}

/** Turns what was read from a file into rows for the user to check. Saves nothing. */
export async function reviewDocument(userId: string, doc: ReadDocument, today = todayIST()): Promise<ReviewView> {
  const lines = doc.rows.flatMap((row): Line[] => {
    const out = printedAmount(row.money_out);
    const paise = out ?? printedAmount(row.money_in);
    return paise ? [{ ...row, date: printedDate(row.date) ?? "", matures_on: printedDate(row.matures_on) ?? "", paise, incoming: !out }] : [];
  });
  if (lines.length === 0) throw new InputError("I didn't find any payments in this file. Try a bank statement, a bill, a payment screenshot or a deposit receipt.");
  if (lines.length > MAX_ROWS) throw new InputError(`This file has ${lines.length} entries. Upload up to ${MAX_ROWS} at a time.`);

  const [{ isCard, proof, rows }, saved] = await Promise.all([classify(doc, lines), alreadySaved(userId, lines, today)]);
  const issuer = redact(doc.issuer).slice(0, 60);

  const review = lines.map((line, i): ReviewRow => {
    const { id, sure } = rows[i].type;
    const incoming = line.incoming && !proof;
    const returned = id === "refund" || id === "redemption";
    const type = (returned ? "income" : id) as RowType;
    const validDate = line.date !== "" && line.date <= today;
    const invested = type === "fd" || type === "equity" || type === "bond" || type === "mutual_fund";
    const row: ReviewRow = {
      type,
      date: validDate ? line.date : today,
      name: redact((type === "fd" && issuer) || line.name || line.description).slice(0, 120),
      amount: formatINR(line.paise).replace("₹", ""),
      incoming,
      category: type === "expense" || type === "income" ? rows[i].category : null,
      sure,
      method: paidBy(line, isCard, Boolean(doc.closing_balance) || lines.length > 1),
      rate: type === "fd" || type === "bond" ? digits(line.rate) : "",
      maturesOn: line.matures_on,
      units: invested ? digits(line.units) : "",
      include: true,
      note: null,
    };
    if (saved.has(i)) row.note = "This looks already saved. Tick it only if it is a different one.";
    else if (id === "redemption") row.note = "Getting your own investment back isn't income, so it is left out.";
    else if (id === "refund") row.note = "A refund or card payment isn't income, so it is left out.";
    if (row.note) return { ...row, include: false };
    if (!validDate) row.note = "The date wasn't clear, so check it.";
    else if (sure < SURE) row.note = "Not sure about this one, so check it.";
    return row;
  });

  const sum = (incoming: boolean) => lines.filter((l) => l.incoming === incoming).reduce((s, l) => s + l.paise, 0n);
  const [moneyIn, moneyOut] = [sum(true), sum(false)];
  const [opening, closing] = [printedAmount(doc.opening_balance), printedAmount(doc.closing_balance)];
  return {
    issuer,
    isCard,
    rows: review,
    moneyIn: formatINR(proof ? 0n : moneyIn),
    moneyOut: formatINR(proof ? moneyIn + moneyOut : moneyOut),
    balances: opening && closing && !isCard ? opening + moneyIn - moneyOut === closing : null,
    unread: doc.rows.length - lines.length,
  };
}

/** Saves the rows the user ticked: all of them, or none if any is wrong. */
export async function saveImport(
  userId: string,
  input: { issuer: string; rows: ReviewRow[] },
  today = todayIST(),
): Promise<Card[]> {
  const rows = input.rows.filter((r) => r.include);
  if (rows.length === 0) throw new InputError("Tick at least one row to save.");
  const account = { account_name: input.issuer || undefined };
  const entries: NewEntry[] = [];
  const items: NewHolding[] = [];

  for (const row of rows) {
    const base = { amount: row.amount, date: row.date };
    const source = { method: row.method ?? undefined, ...account };
    const own = { method: row.method ?? ("net_banking" as const), ...account };
    switch (row.type) {
      case "expense":
      case "income":
        entries.push({ ...base, kind: row.type, merchant: row.name, category: row.category ?? "other", source });
        break;
      case "card_bill":
        entries.push({ ...base, kind: "transfer", note: row.name, source: { method: "net_banking", ...account }, to: { method: "credit_card" } });
        break;
      case "cash_withdrawal":
        entries.push({ ...base, kind: "transfer", note: row.name, source: { method: "debit_card", ...account }, to: { method: "cash" } });
        break;
      case "own_transfer": {
        const other = { method: "net_banking" as const, account_name: "My other account" };
        entries.push({ ...base, kind: "transfer", note: row.name, source: row.incoming ? other : own, to: row.incoming ? own : other });
        break;
      }
      default:
        if (row.type === "fd" && (!row.rate || !row.maturesOn)) {
          throw new InputError(`Fill in the interest rate and maturity date for ${row.name}, or untick it.`);
        }
        if ((row.type === "equity" || row.type === "bond") && !row.units) {
          throw new InputError(`Fill in how many ${row.type === "bond" ? "bonds" : "shares"} for ${row.name}, or untick it.`);
        }
        items.push({
          ...base,
          type: row.type,
          name: row.name,
          units: row.units || undefined,
          rate: row.rate || undefined,
          matures_on: row.maturesOn || undefined,
        });
    }
  }

  const batchId = randomUUID();
  const cards: Card[] = [];
  if (items.length) {
    cards.push({ type: "holdings", holdings: await addHoldings({ userId, batchId, entryMethod: "file", items, today }) });
  }
  if (entries.length) {
    try {
      cards.unshift({ type: "entries", title: "added", entries: await addTransactions({ userId, batchId, entryMethod: "file", entries, today }) });
    } catch (error) {
      await removeLots(userId, { batchId });
      throw error;
    }
  }
  return cards;
}
