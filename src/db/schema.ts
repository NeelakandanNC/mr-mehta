import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import type { ActionStatus, AppToolView, ConnectionStatus } from "../lib/cards";

/** A connected app's tool as its owner reviewed it. */
export type StoredTool = AppToolView & { schema: Record<string, unknown> };

/**
 * Row level security is on for every table and no policies are defined, so the
 * public Supabase API can read nothing. Only our server reaches these tables,
 * and every query there is scoped to the signed-in user.
 */

export const accountType = pgEnum("account_type", ["cash", "bank", "credit_card", "wallet"]);
export const transactionKind = pgEnum("transaction_kind", [
  "expense",
  "income",
  "transfer",
  "investment",
]);
export const paymentMethod = pgEnum("payment_method", [
  "cash",
  "upi",
  "credit_card",
  "debit_card",
  "net_banking",
  "wallet",
  "unspecified",
]);
export const entryMethod = pgEnum("entry_method", ["voice", "text", "file", "mcp"]);
export const holdingType = pgEnum("holding_type", ["fd", "equity", "mutual_fund", "bond"]);
export const fundType = pgEnum("fund_type", ["equity", "debt"]);
export const frequency = pgEnum("frequency", [
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
  "at_maturity",
]);
export const shareLevel = pgEnum("share_level", ["totals", "full"]);
export const debtOrder = pgEnum("debt_order", ["highest_rate", "smallest_balance"]);
export const chatRole = pgEnum("chat_role", ["user", "assistant"]);

const id = () => uuid().primaryKey().defaultRandom();
const userId = () =>
  uuid()
    .notNull()
    .references(() => authUsers.id, { onDelete: "cascade" });
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: userId(),
    type: accountType().notNull(),
    name: text().notNull(),
    /** Last 4 digits only, as a label. Never store a full number. */
    last4: text(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("accounts_user_type_name").on(t.userId, t.type, sql`lower(${t.name})`),
    check("accounts_last4", sql`${t.last4} ~ '^[0-9]{4}$'`),
  ],
).enableRLS();

export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    userId: userId(),
    /** Entries from one message share a batch, so Undo reverses them together. */
    batchId: uuid().notNull(),
    kind: transactionKind().notNull(),
    amountPaise: bigint({ mode: "bigint" }).notNull(),
    occurredOn: date({ mode: "string" }).notNull(),
    occurredAt: time(),
    merchant: text(),
    category: text(),
    note: text(),
    entryMethod: entryMethod().notNull(),
    /** What we filled in ourselves, shown on the card. */
    assumptions: jsonb().$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("transactions_user_date").on(t.userId, t.occurredOn),
    index("transactions_user_batch").on(t.userId, t.batchId),
    check("transactions_amount_positive", sql`${t.amountPaise} > 0`),
  ],
).enableRLS();

/**
 * How a transaction moved money, one row per account. Money leaving is negative
 * and money arriving is positive, so the two sides of a transfer add up to zero.
 */
export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: id(),
    transactionId: uuid()
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    userId: userId(),
    accountId: uuid().references(() => accounts.id),
    method: paymentMethod().notNull(),
    amountPaise: bigint({ mode: "bigint" }).notNull(),
  },
  (t) => [
    index("transaction_splits_transaction").on(t.transactionId),
    index("transaction_splits_user").on(t.userId),
  ],
).enableRLS();

export const chatThreads = pgTable(
  "chat_threads",
  { id: id(), userId: userId(), createdAt: createdAt() },
  (t) => [index("chat_threads_user").on(t.userId, t.createdAt)],
).enableRLS();

export const chatMessages = pgTable(
  "chat_messages",
  {
    /** Chosen by the browser, so a retried request cannot save twice. */
    id: uuid().primaryKey(),
    threadId: uuid()
      .notNull()
      .references(() => chatThreads.id, { onDelete: "cascade" }),
    userId: userId(),
    role: chatRole().notNull(),
    text: text().notNull(),
    cards: jsonb().$type<unknown[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [index("chat_messages_thread").on(t.threadId, t.createdAt)],
).enableRLS();

/** One FD, or everything held of one share, fund or bond on one platform. */
export const holdings = pgTable(
  "holdings",
  {
    id: id(),
    userId: userId(),
    type: holdingType().notNull(),
    /** Bank, company, scheme or issuer. */
    name: text().notNull(),
    /** App or broker. */
    platform: text(),
    fundType: fundType(),
    /** Latest price of one unit in ten-thousandths of a rupee, as NAVs have 4 decimals. */
    priceE4: bigint({ mode: "bigint" }),
    priceAsOf: date({ mode: "string" }),
    /** FD interest or bond coupon, in hundredths of a percent. */
    rateBps: integer(),
    payout: frequency(),
    compounding: frequency(),
    maturesOn: date({ mode: "string" }),
    /** Face value of one bond. */
    facePaise: bigint({ mode: "bigint" }),
    createdAt: createdAt(),
  },
  (t) => [index("holdings_user").on(t.userId, t.type)],
).enableRLS();

/** Each purchase is its own lot, because how long it is held decides the tax. */
export const holdingLots = pgTable(
  "holding_lots",
  {
    id: id(),
    holdingId: uuid()
      .notNull()
      .references(() => holdings.id, { onDelete: "cascade" }),
    userId: userId(),
    batchId: uuid().notNull(),
    /** Units in ten-thousandths. Empty for FDs. */
    unitsE4: bigint({ mode: "bigint" }),
    costPaise: bigint({ mode: "bigint" }).notNull(),
    boughtOn: date({ mode: "string" }).notNull(),
    isSip: boolean().notNull().default(false),
    entryMethod: entryMethod().notNull(),
    assumptions: jsonb().$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("holding_lots_user").on(t.userId, t.boughtOn),
    index("holding_lots_holding").on(t.holdingId),
    check("holding_lots_cost_positive", sql`${t.costPaise} > 0`),
  ],
).enableRLS();

/** What the user tells us for tax that their entries cannot show. */
export const taxProfiles = pgTable("tax_profiles", {
  userId: uuid()
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  age: text(),
  /** Paise as strings, keyed by the field names in TAX_DETAILS. */
  details: jsonb().$type<Record<string, string>>().notNull().default({}),
  parentsSenior: boolean().notNull().default(false),
  updatedAt: createdAt(),
}).enableRLS();

export const families = pgTable("families", {
  id: id(),
  name: text().notNull(),
  createdAt: createdAt(),
}).enableRLS();

/** The user is the key, so nobody can be in two families. */
export const familyMembers = pgTable(
  "family_members",
  {
    userId: uuid()
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    displayName: text().notNull(),
    share: shareLevel().notNull().default("totals"),
    joinedAt: createdAt(),
  },
  (t) => [index("family_members_family").on(t.familyId, t.joinedAt)],
).enableRLS();

/** Only a hash of the link's secret is kept. */
export const familyInvites = pgTable(
  "family_invites",
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    createdBy: uuid()
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("family_invites_family").on(t.familyId)],
).enableRLS();

export const goals = pgTable(
  "goals",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    targetPaise: bigint({ mode: "bigint" }).notNull(),
    savedPaise: bigint({ mode: "bigint" }).notNull().default(sql`0`),
    dueOn: date({ mode: "string" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("goals_user_name").on(t.userId, sql`lower(${t.name})`),
    check("goals_amounts", sql`${t.targetPaise} > 0 and ${t.savedPaise} >= 0`),
  ],
).enableRLS();

export const debts = pgTable(
  "debts",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    /** Still to be paid. Zero once it is cleared. */
    balancePaise: bigint({ mode: "bigint" }).notNull(),
    /** Yearly, in hundredths of a percent. */
    rateBps: integer().notNull(),
    monthlyPaise: bigint({ mode: "bigint" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("debts_user_name").on(t.userId, sql`lower(${t.name})`),
    check("debts_amounts", sql`${t.balancePaise} >= 0 and ${t.monthlyPaise} > 0 and ${t.rateBps} >= 0`),
  ],
).enableRLS();

/** How someone chose to pay off everything they owe. */
export const debtPlans = pgTable("debt_plans", {
  userId: uuid()
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  extraPaise: bigint({ mode: "bigint" }).notNull().default(sql`0`),
  order: debtOrder().notNull().default("highest_rate"),
}).enableRLS();

/** A page anyone with the link can open. No row means nothing is public. */
export const publicProfiles = pgTable("public_profiles", {
  userId: uuid()
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  slug: text().notNull().unique(),
  displayName: text().notNull(),
  /** Off means percentages only. */
  showAmounts: boolean().notNull().default(false),
  createdAt: createdAt(),
}).enableRLS();

/** Other apps someone connected over MCP, such as a broker. */
export const mcpConnections = pgTable(
  "mcp_connections",
  {
    id: id(),
    userId: userId(),
    name: text().notNull(),
    url: text().notNull(),
    status: text().$type<ConnectionStatus>().notNull().default("sign_in"),
    /** Sign-in tokens, encrypted. The key is not in the database. */
    secret: text(),
    /** Set only while a sign-in is under way. A hash, like an invite's. */
    stateHash: text().unique(),
    tools: jsonb().$type<StoredTool[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("mcp_connections_user_url").on(t.userId, t.url)],
).enableRLS();

/** Something to do in a connected app, held until its owner says yes. */
export const mcpActions = pgTable(
  "mcp_actions",
  {
    id: id(),
    userId: userId(),
    connectionId: uuid()
      .notNull()
      .references(() => mcpConnections.id, { onDelete: "cascade" }),
    app: text().notNull(),
    tool: text().notNull(),
    title: text().notNull(),
    args: jsonb().$type<Record<string, unknown>>().notNull(),
    status: text().$type<ActionStatus>().notNull().default("waiting"),
    result: text(),
    createdAt: createdAt(),
  },
  (t) => [index("mcp_actions_user").on(t.userId, t.createdAt)],
).enableRLS();

/** How often each person used a paid feature today. Holds counts only. */
export const dailyUsage = pgTable(
  "daily_usage",
  {
    day: date({ mode: "string" }).notNull(),
    /** A user id, or "everyone" for the total. */
    who: text().notNull(),
    kind: text().notNull(),
    used: integer().notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.day, t.who, t.kind] })],
).enableRLS();
