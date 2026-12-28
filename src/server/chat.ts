import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { chatMessages, chatThreads } from "@/db/schema";
import type { Card } from "@/lib/cards";
import { getPortfolio } from "./holdings";
import { getActions } from "./mcp/actions";
import { getEntries } from "./transactions";

export type StoredMessage = { id: string; role: "user" | "assistant"; text: string; cards: Card[] };

/** Each person has one running conversation for now. */
export async function currentThread(userId: string): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: chatThreads.id })
    .from(chatThreads)
    .where(eq(chatThreads.userId, userId))
    .orderBy(desc(chatThreads.createdAt))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await db
    .insert(chatThreads)
    .values({ userId })
    .returning({ id: chatThreads.id });
  return created.id;
}

export async function loadMessages(
  userId: string,
  threadId: string,
  limit: number,
): Promise<StoredMessage[]> {
  const rows = await getDb()
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.userId, userId)))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse().map((r) => ({
    id: r.id,
    role: r.role,
    text: r.text,
    cards: r.cards as Card[],
  }));
}

/** Entry cards may be out of date after an edit or undo, so reload what they show. */
export async function refreshCards(
  userId: string,
  messages: StoredMessage[],
): Promise<StoredMessage[]> {
  const ids = messages.flatMap((m) =>
    m.cards.flatMap((c) => (c.type === "entries" ? c.entries.map((e) => e.id) : [])),
  );
  const latest = new Map((await getEntries(userId, [...new Set(ids)])).map((e) => [e.id, e]));
  const hasHoldings = messages.some((m) => m.cards.some((c) => c.type === "holdings"));
  const held = new Map(
    hasHoldings ? (await getPortfolio(userId)).holdings.map((h) => [h.id, h]) : [],
  );
  const asked = messages.flatMap((m) => m.cards.flatMap((c) => (c.type === "approval" ? [c.approval.id] : [])));
  const actions = new Map((await getActions(userId, asked)).map((a) => [a.id, a]));
  return messages.map((m) => ({
    ...m,
    cards: m.cards.map((c) => {
      if (c.type === "entries") {
        return { ...c, entries: c.entries.flatMap((e) => latest.get(e.id) ?? []) };
      }
      if (c.type === "holdings") {
        return { ...c, holdings: c.holdings.flatMap((h) => held.get(h.id) ?? []) };
      }
      if (c.type === "approval") {
        // Disconnecting an app removes its requests, so they can no longer be approved.
        return { ...c, approval: actions.get(c.approval.id) ?? { ...c.approval, status: "expired" as const } };
      }
      return c;
    }),
  }));
}

/** Returns false if this message id was already used. */
export async function saveMessage(
  message: StoredMessage & { userId: string; threadId: string },
): Promise<boolean> {
  const rows = await getDb()
    .insert(chatMessages)
    .values(message)
    .onConflictDoNothing()
    .returning({ id: chatMessages.id });
  return rows.length === 1;
}

/** Adds something Mr. Mehta says by himself, after a call or an approval. */
export async function saveReply(userId: string, text: string): Promise<{ id: string; text: string }> {
  const id = randomUUID();
  await saveMessage({ id, threadId: await currentThread(userId), userId, role: "assistant", text, cards: [] });
  return { id, text };
}

/** The person's last words, to answer in the same language. */
export async function lastWords(userId: string): Promise<string> {
  const [row] = await getDb()
    .select({ text: chatMessages.text })
    .from(chatMessages)
    .where(and(eq(chatMessages.userId, userId), eq(chatMessages.role, "user")))
    .orderBy(desc(chatMessages.createdAt))
    .limit(1);
  return row?.text ?? "Hello";
}
