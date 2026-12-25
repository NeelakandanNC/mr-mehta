import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { holdingLots, transactions } from "@/db/schema";
import { removeLots } from "./holdings";
import { undo } from "./transactions";

/** Reverses everything saved by the latest message, entries and investments alike. */
export async function undoLast(userId: string) {
  const db = getDb();
  const [[entry], [lot]] = await Promise.all([
    db
      .select({ batchId: transactions.batchId, at: transactions.createdAt })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt)))
      .orderBy(desc(transactions.createdAt), desc(transactions.occurredOn))
      .limit(1),
    db
      .select({ batchId: holdingLots.batchId, at: holdingLots.createdAt })
      .from(holdingLots)
      .where(and(eq(holdingLots.userId, userId), isNull(holdingLots.deletedAt)))
      .orderBy(desc(holdingLots.createdAt))
      .limit(1),
  ]);
  const latest = !lot || (entry && entry.at >= lot.at) ? entry : lot;
  if (!latest) return { entries: [], holdings: 0 };
  const entries = await undo(userId, { batchId: latest.batchId });
  return { entries, holdings: await removeLots(userId, { batchId: latest.batchId }) };
}
