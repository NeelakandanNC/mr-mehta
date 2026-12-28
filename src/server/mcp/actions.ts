import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { mcpActions } from "@/db/schema";
import type { ApprovalView } from "@/lib/cards";
import { InputError } from "@/server/transactions";
import { AppRefused, AppSilent, callApp, label } from "./connections";

type Action = typeof mcpActions.$inferSelect;

/** Prices and minds change, so an old yes button stops working. */
const EXPIRES_MS = 30 * 60_000;

/** Every value that will be sent, one per line, so nothing in the action is hidden. */
export function describeArgs(args: Record<string, unknown>, path = ""): { label: string; value: string }[] {
  return Object.entries(args).flatMap(([key, value]) => {
    const name = path ? `${path}, ${label(key).toLowerCase()}` : label(key);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      const inner = describeArgs(value as Record<string, unknown>, name);
      if (inner.length) return inner;
    }
    return [{ label: name, value: typeof value === "string" ? value : JSON.stringify(value) }];
  });
}

const view = (a: Action): ApprovalView => ({
  id: a.id,
  app: a.app,
  title: a.title,
  details: describeArgs(a.args),
  status: a.status === "waiting" && Date.now() - a.createdAt.getTime() > EXPIRES_MS ? "expired" : a.status,
});

/** Holds an action until its owner decides. Nothing is sent to the app here. */
export async function holdAction(
  userId: string,
  action: { connectionId: string; app: string; tool: string; title: string; args: Record<string, unknown> },
): Promise<ApprovalView> {
  const [row] = await getDb().insert(mcpActions).values({ userId, ...action }).returning();
  return view(row);
}

export async function getActions(userId: string, ids: string[]): Promise<ApprovalView[]> {
  if (ids.length === 0) return [];
  const rows = await getDb()
    .select()
    .from(mcpActions)
    .where(and(eq(mcpActions.userId, userId), inArray(mcpActions.id, ids)));
  return rows.map(view);
}

/** Moves an action on from "waiting". Only one request can do this, so nothing runs twice. */
async function take(userId: string, id: string, status: "running" | "declined"): Promise<Action> {
  const mine = and(eq(mcpActions.id, id), eq(mcpActions.userId, userId));
  const [found] = await getDb().select().from(mcpActions).where(mine);
  if (!found) throw new InputError("That request no longer exists.");
  if (view(found).status === "expired") throw new InputError("This is more than 30 minutes old. Ask for it again.");
  const [row] = await getDb()
    .update(mcpActions)
    .set({ status })
    .where(and(mine, eq(mcpActions.status, "waiting")))
    .returning();
  if (!row) throw new InputError("This was already answered.");
  return row;
}

export async function declineAction(userId: string, id: string): Promise<ApprovalView> {
  return view(await take(userId, id, "declined"));
}

/** Runs exactly what was held, never anything sent by the browser. */
export async function approveAction(userId: string, id: string): Promise<{ approval: ApprovalView; said: string }> {
  const action = await take(userId, id, "running");
  let status: Action["status"] = "done";
  let said: string;
  try {
    said = await callApp(userId, action.connectionId, action.tool, action.args);
  } catch (error) {
    if (error instanceof AppRefused) status = "failed";
    else if (error instanceof AppSilent) status = "unclear";
    else {
      await getDb().update(mcpActions).set({ status: "unclear" }).where(eq(mcpActions.id, id));
      throw error;
    }
    said = error.message;
  }
  const [row] = await getDb()
    .update(mcpActions)
    .set({ status, result: said })
    .where(eq(mcpActions.id, id))
    .returning();
  // The app was disconnected meanwhile, which removes its actions.
  return { approval: view(row ?? { ...action, status }), said };
}
