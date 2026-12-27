import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db";
import { accounts, transactions, transactionSplits } from "@/db/schema";
import type { EntryView } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, label, type Method } from "@/lib/categories";
import { friendlyDate, isRealDate, todayIST } from "@/lib/date";
import { formatINR } from "@/lib/money/format";
import { parseAmount } from "@/lib/money/parse";
import { redact } from "@/lib/redact";

/** A problem the model or the user can fix. The message is safe to show. */
export class InputError extends Error {}

type SplitMethod = Method | "unspecified";
type AccountType = (typeof accounts.$inferSelect)["type"];

export type SourceInput = {
  method?: Method;
  /** Bank, card or wallet name if the user said one, such as "HDFC". */
  account_name?: string;
  account_last4?: string;
};

export type NewEntry = {
  kind: "expense" | "income" | "transfer";
  amount: string;
  date?: string;
  time?: string;
  merchant?: string;
  category?: string;
  note?: string;
  source?: SourceInput;
  /** Only for one purchase paid from several accounts. */
  splits?: (SourceInput & { amount: string })[];
  /** Only for transfers: where the money arrived. */
  to?: SourceInput;
};

const ACCOUNT_TYPE: Record<Method, AccountType> = {
  cash: "cash",
  upi: "bank",
  debit_card: "bank",
  net_banking: "bank",
  credit_card: "credit_card",
  wallet: "wallet",
};

const DEFAULT_ACCOUNT_NAME: Record<AccountType, string> = {
  cash: "Cash",
  bank: "Bank account",
  credit_card: "Credit card",
  wallet: "Wallet",
};

function amountOrThrow(input: string): bigint {
  const result = parseAmount(input);
  if (!result.ok) throw new InputError(`Amount "${input}": ${result.error}.`);
  return result.paise;
}

function dateOrThrow(value: string, today: string): string {
  if (!isRealDate(value)) throw new InputError(`"${value}" is not a real date. Use YYYY-MM-DD.`);
  if (value > today) {
    throw new InputError(`${value} is in the future. Only record money that has already moved.`);
  }
  return value;
}

function clean(value: string | undefined | null, max = 120): string | null {
  const text = value?.trim();
  return text ? redact(text).slice(0, max) : null;
}

/** A card bill or ATM withdrawal moves money; counting it as spending counts it twice. */
function assertNotTransfer(entry: NewEntry) {
  if (entry.kind !== "expense") return;
  const text = `${entry.merchant ?? ""} ${entry.note ?? ""}`;
  if (/(credit\s*card|\bcc)\s*(bill|payment|due)|atm\s*(withdraw|cash)|cash withdrawal/i.test(text)) {
    throw new InputError(
      "A credit card bill payment or cash withdrawal is a transfer, not an expense. Send it again with kind \"transfer\" and fill in `to`.",
    );
  }
}

function assertCategory(entry: { kind: string; category?: string | null }) {
  if (!entry.category) return;
  const allowed: readonly string[] =
    entry.kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (entry.kind === "transfer") throw new InputError("A transfer has no category.");
  if (!allowed.includes(entry.category)) {
    throw new InputError(`Unknown ${entry.kind} category. Use one of: ${allowed.join(", ")}.`);
  }
}

async function resolveAccount(
  tx: Tx,
  userId: string,
  method: SplitMethod,
  source: SourceInput,
): Promise<string | null> {
  if (method === "unspecified") return null;
  const type = ACCOUNT_TYPE[method];
  const wanted = type === "cash" ? null : clean(source.account_name, 60);

  if (!wanted) {
    const [recent] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .leftJoin(transactionSplits, eq(transactionSplits.accountId, accounts.id))
      .leftJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
      .where(and(eq(accounts.userId, userId), eq(accounts.type, type)))
      .orderBy(sql`${transactions.createdAt} desc nulls last`, desc(accounts.createdAt))
      .limit(1);
    if (recent) return recent.id;
  }

  const name = wanted ?? DEFAULT_ACCOUNT_NAME[type];
  const last4 = /^\d{4}$/.test(source.account_last4 ?? "") ? source.account_last4 : null;
  await tx.insert(accounts).values({ userId, type, name, last4 }).onConflictDoNothing();
  const [account] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.type, type),
        sql`lower(${accounts.name}) = lower(${name})`,
      ),
    );
  return account.id;
}

/** The method last used for this kind of spend, so people need not repeat it. */
async function lastMethod(
  tx: Tx,
  userId: string,
  kind: NewEntry["kind"],
  category: string | null,
): Promise<Method | null> {
  if (!category) return null;
  const [row] = await tx
    .select({ method: transactionSplits.method })
    .from(transactionSplits)
    .innerJoin(transactions, eq(transactions.id, transactionSplits.transactionId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, kind),
        eq(transactions.category, category),
        isNull(transactions.deletedAt),
        sql`${transactionSplits.method} <> 'unspecified'`,
      ),
    )
    .orderBy(desc(transactions.createdAt))
    .limit(1);
  return row ? (row.method as Method) : null;
}

type SplitRow = { method: SplitMethod; accountId: string | null; amountPaise: bigint };

async function buildSplits(
  tx: Tx,
  userId: string,
  entry: NewEntry,
  amount: bigint,
  category: string | null,
  assumptions: string[],
): Promise<SplitRow[]> {
  if (entry.kind === "transfer") {
    if (!entry.source?.method || !entry.to?.method) {
      throw new InputError("A transfer needs `source.method` and `to.method`.");
    }
    const from = await resolveAccount(tx, userId, entry.source.method, entry.source);
    const to = await resolveAccount(tx, userId, entry.to.method, entry.to);
    if (from === to) {
      throw new InputError("The two sides of a transfer must be different accounts. Name each one.");
    }
    return [
      { method: entry.source.method, accountId: from, amountPaise: -amount },
      { method: entry.to.method, accountId: to, amountPaise: amount },
    ];
  }

  const sign = entry.kind === "income" ? 1n : -1n;

  if (entry.splits?.length) {
    const rows: SplitRow[] = [];
    let sum = 0n;
    for (const split of entry.splits) {
      const part = amountOrThrow(split.amount);
      const method = split.method ?? "unspecified";
      sum += part;
      rows.push({
        method,
        accountId: await resolveAccount(tx, userId, method, split),
        amountPaise: sign * part,
      });
    }
    if (sum !== amount) {
      throw new InputError(
        `The parts add up to ${formatINR(sum)}, but the total is ${formatINR(amount)}. Ask the user which is right.`,
      );
    }
    return rows;
  }

  let method: SplitMethod = entry.source?.method ?? "unspecified";
  if (method === "unspecified") {
    const previous = await lastMethod(tx, userId, entry.kind, category);
    if (previous) {
      method = previous;
      assumptions.push(`${label(previous)}, same as your last ${label(category!).toLowerCase()} entry`);
    } else {
      assumptions.push(
        entry.kind === "income"
          ? "You didn't say where it arrived"
          : "You didn't say how you paid",
      );
    }
  }
  const accountId = await resolveAccount(tx, userId, method, entry.source ?? {});
  return [{ method, accountId, amountPaise: sign * amount }];
}

/** Saves every entry or none of them. */
export async function addTransactions(input: {
  userId: string;
  batchId: string;
  entryMethod: "voice" | "text" | "file";
  entries: NewEntry[];
  today?: string;
  /** Gives each entry its own batch, so they undo one at a time. */
  batchPerEntry?: boolean;
}): Promise<EntryView[]> {
  const { userId, batchId, entryMethod } = input;
  const today = input.today ?? todayIST();
  if (input.entries.length === 0) throw new InputError("There are no entries to add.");

  const ids = await getDb().transaction(async (tx) => {
    const saved: string[] = [];
    for (const entry of input.entries) {
      assertNotTransfer(entry);
      assertCategory(entry);
      const amount = amountOrThrow(entry.amount);
      const category = entry.kind === "transfer" ? null : (entry.category ?? "other");
      const assumptions: string[] = [];
      if (!entry.date) assumptions.push("Dated today");
      if (entry.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time)) {
        throw new InputError(`"${entry.time}" is not a time. Use 24-hour HH:MM.`);
      }
      const splits = await buildSplits(tx, userId, entry, amount, category, assumptions);

      const [row] = await tx
        .insert(transactions)
        .values({
          userId,
          batchId: input.batchPerEntry ? randomUUID() : batchId,
          entryMethod,
          kind: entry.kind,
          amountPaise: amount,
          occurredOn: entry.date ? dateOrThrow(entry.date, today) : today,
          occurredAt: entry.time ?? null,
          merchant: clean(entry.merchant),
          category,
          note: clean(entry.note, 280),
          assumptions,
        })
        .returning({ id: transactions.id });
      await tx
        .insert(transactionSplits)
        .values(splits.map((s) => ({ ...s, userId, transactionId: row.id })));
      saved.push(row.id);
    }
    return saved;
  });

  return getEntries(userId, ids, today);
}

export type EntryPatch = {
  /** Turns spending into income or back, for an entry that was understood the wrong way round. */
  kind?: "expense" | "income";
  amount?: string;
  date?: string;
  merchant?: string | null;
  category?: string;
  note?: string | null;
  source?: SourceInput;
};

export async function editTransaction(
  userId: string,
  id: string,
  patch: EntryPatch,
  today = todayIST(),
): Promise<EntryView> {
  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(transactions)
      .where(
        and(eq(transactions.id, id), eq(transactions.userId, userId), isNull(transactions.deletedAt)),
      )
      .for("update");
    if (!current) throw new InputError("That entry was not found.");
    const kind = patch.kind ?? current.kind;
    const flipped = kind !== current.kind;
    if (flipped && !["expense", "income"].includes(current.kind)) {
      throw new InputError("Only spending and income can be switched. Undo this entry and add it again.");
    }
    assertCategory({ kind, category: patch.category });
    // Most categories belong to one side only.
    const known: readonly string[] = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const kept = flipped && !known.includes(current.category ?? "other") ? "other" : current.category;

    const splits = await tx
      .select()
      .from(transactionSplits)
      .where(eq(transactionSplits.transactionId, id));
    const amount = patch.amount === undefined ? current.amountPaise : amountOrThrow(patch.amount);
    const amountChanged = amount !== current.amountPaise;
    let assumptions = current.assumptions;

    if (current.kind === "transfer") {
      if (patch.source?.method) {
        throw new InputError("To change a transfer's accounts, undo it and add it again.");
      }
    } else if (splits.length > 1 && (amountChanged || patch.source?.method)) {
      throw new InputError("This entry is split across accounts. Undo it and add it again.");
    }

    if (amountChanged || flipped) {
      for (const split of splits) {
        await tx
          .update(transactionSplits)
          .set({
            amountPaise: amountChanged
              ? split.amountPaise < 0n !== flipped ? -amount : amount
              : -split.amountPaise,
          })
          .where(eq(transactionSplits.id, split.id));
      }
    }
    if (patch.source?.method) {
      const accountId = await resolveAccount(tx, userId, patch.source.method, patch.source);
      await tx
        .update(transactionSplits)
        .set({ method: patch.source.method, accountId })
        .where(eq(transactionSplits.id, splits[0].id));
      assumptions = assumptions.filter((a) => a === "Dated today");
    }
    if (patch.date) assumptions = assumptions.filter((a) => a !== "Dated today");

    await tx
      .update(transactions)
      .set({
        kind,
        amountPaise: amount,
        occurredOn: patch.date ? dateOrThrow(patch.date, today) : current.occurredOn,
        merchant: patch.merchant === undefined ? current.merchant : clean(patch.merchant),
        category: patch.category ?? kept,
        note: patch.note === undefined ? current.note : clean(patch.note, 280),
        assumptions,
      })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
  });

  const [entry] = await getEntries(userId, [id], today);
  return entry;
}

/** Reverses one entry, or everything from one message. Rows are kept but hidden. */
export async function undo(
  userId: string,
  target: { id: string } | { batchId: string } | "last",
): Promise<EntryView[]> {
  const db = getDb();
  const mine = and(eq(transactions.userId, userId), isNull(transactions.deletedAt));
  let match;

  if (target === "last") {
    const [latest] = await db
      .select({ batchId: transactions.batchId })
      .from(transactions)
      .where(mine)
      .orderBy(desc(transactions.createdAt), desc(transactions.occurredOn))
      .limit(1);
    if (!latest) return [];
    match = eq(transactions.batchId, latest.batchId);
  } else if ("id" in target) {
    match = eq(transactions.id, target.id);
  } else {
    match = eq(transactions.batchId, target.batchId);
  }

  const rows = await db
    .update(transactions)
    .set({ deletedAt: new Date() })
    .where(and(mine, match))
    .returning({ id: transactions.id });
  return getEntries(
    userId,
    rows.map((r) => r.id),
  );
}

/** The latest saved, or with a kind, the latest by date. */
export async function recentEntries(
  userId: string,
  limit = 10,
  kind?: "expense" | "income",
): Promise<EntryView[]> {
  const rows = await getDb()
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        isNull(transactions.deletedAt),
        kind ? eq(transactions.kind, kind) : undefined,
      ),
    )
    .orderBy(
      ...(kind
        ? [desc(transactions.occurredOn), desc(transactions.createdAt)]
        : [desc(transactions.createdAt), desc(transactions.occurredOn)]),
    )
    .limit(limit);
  return getEntries(
    userId,
    rows.map((r) => r.id),
  );
}

/** What was spent on one day, largest first. */
export async function expensesOn(userId: string, date: string): Promise<EntryView[]> {
  const rows = await getDb()
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        eq(transactions.occurredOn, date),
        isNull(transactions.deletedAt),
      ),
    )
    .orderBy(desc(transactions.amountPaise), desc(transactions.createdAt))
    .limit(100);
  return getEntries(
    userId,
    rows.map((r) => r.id),
  );
}

/** Loads entries in the order given. Ids that belong to someone else are left out. */
export async function getEntries(
  userId: string,
  ids: string[],
  today = todayIST(),
): Promise<EntryView[]> {
  if (ids.length === 0) return [];
  const db = getDb();
  const [rows, splits] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids))),
    db
      .select({
        transactionId: transactionSplits.transactionId,
        method: transactionSplits.method,
        amountPaise: transactionSplits.amountPaise,
        account: accounts.name,
        last4: accounts.last4,
      })
      .from(transactionSplits)
      .leftJoin(accounts, eq(accounts.id, transactionSplits.accountId))
      .where(
        and(eq(transactionSplits.userId, userId), inArray(transactionSplits.transactionId, ids)),
      )
      // Money leaving comes first, so a transfer reads "from, to".
      .orderBy(asc(transactionSplits.amountPaise)),
  ]);

  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id): EntryView[] => {
    const row = byId.get(id);
    if (!row) return [];
    return [
      {
        id: row.id,
        batchId: row.batchId,
        kind: row.kind,
        amountPaise: row.amountPaise.toString(),
        amount: formatINR(row.amountPaise),
        occurredOn: row.occurredOn,
        dateLabel: friendlyDate(row.occurredOn, today),
        time: row.occurredAt?.slice(0, 5) ?? null,
        merchant: row.merchant,
        category: row.category,
        note: row.note,
        assumptions: row.assumptions,
        undone: row.deletedAt !== null,
        sources: splits
          .filter((s) => s.transactionId === id)
          .map((s) => ({
            method: s.method,
            account: s.account && (s.last4 ? `${s.account} ••${s.last4}` : s.account),
            amount: formatINR(s.amountPaise < 0n ? -s.amountPaise : s.amountPaise),
          })),
      },
    ];
  });
}
