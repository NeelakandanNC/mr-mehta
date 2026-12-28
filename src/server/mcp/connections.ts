import "server-only";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpError, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { mcpConnections, type StoredTool } from "@/db/schema";
import type { AppView } from "@/lib/cards";
import { redactPan } from "@/lib/redact";
import { InputError } from "@/server/transactions";
import { checkUrl, safeFetch } from "./net";
import { hashState, SignIn } from "./sign-in";
import { canConnect } from "./vault";

type Connection = typeof mcpConnections.$inferSelect;

const MAX_APPS = 5;
const MAX_TOOLS = 40;
const MAX_SCHEMA = 12_000;
const MAX_RESULT = 12_000;
/** A sign-in that takes longer than this has to be started again. */
const SIGN_IN_MINUTES = 30;

const clean = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);
const words = (name: string) => {
  const spaced = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").trim().toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};
export const label = words;

/** Only a tool the app itself marks as reading may run without asking. */
function toStored(tool: Tool, before: StoredTool[]): StoredTool {
  const known = before.find((t) => t.name === tool.name);
  return {
    name: tool.name,
    title: clean(tool.title ?? tool.annotations?.title ?? words(tool.name), 80),
    about: clean(tool.description ?? "", 600),
    asks: tool.annotations?.readOnlyHint !== true || tool.annotations.destructiveHint === true,
    on: known?.on ?? true,
    schema: tool.inputSchema,
  };
}

/** Opens a connection to the app, runs one piece of work and closes it again. */
async function withApp<T>(connection: Connection, signIn: SignIn, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "mr-mehta", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(checkUrl(connection.url), {
    authProvider: signIn,
    fetch: safeFetch,
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 },
  });
  try {
    await client.connect(transport, { timeout: 20_000 });
    return await work(client);
  } finally {
    await client.close().catch(() => {});
  }
}

async function readTools(client: Client): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools({ cursor }, { timeout: 20_000 });
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor && tools.length < MAX_TOOLS);
  return tools.slice(0, MAX_TOOLS).filter((t) => JSON.stringify(t.inputSchema).length <= MAX_SCHEMA);
}

async function own(userId: string, id: string): Promise<Connection> {
  const [row] = await getDb()
    .select()
    .from(mcpConnections)
    .where(and(eq(mcpConnections.id, id), eq(mcpConnections.userId, userId)));
  if (!row) throw new InputError("That app is no longer connected.");
  return row;
}

async function change(id: string, values: Partial<Connection>) {
  await getDb().update(mcpConnections).set(values).where(eq(mcpConnections.id, id));
}

/** Reads the app's tools, or returns the address where the person signs in first. */
async function open(connection: Connection, origin: string): Promise<{ goTo: string | null }> {
  const signIn = new SignIn(connection, origin);
  try {
    const tools = await withApp(connection, signIn, readTools);
    if (tools.length === 0) throw new InputError(`${connection.name} has nothing Mr. Mehta can use.`);
    await change(connection.id, { status: "review", tools: tools.map((t) => toStored(t, connection.tools)) });
    return { goTo: null };
  } catch (error) {
    if (error instanceof UnauthorizedError && signIn.goTo) {
      // The address comes from the app, so it must be an ordinary web page.
      return { goTo: checkUrl(signIn.goTo.href).href };
    }
    if (error instanceof InputError) throw error;
    console.error("connecting an app failed", error instanceof Error ? error.name : "unknown");
    throw new InputError(`${connection.name} did not answer as an MCP server. Check the address and try again.`);
  }
}

export async function addConnection(userId: string, input: { url: string; name?: string }, origin: string) {
  if (!canConnect()) throw new InputError("Connecting apps is not set up on this site yet.");
  const url = checkUrl(input.url);
  const db = getDb();
  const mine = await db.select({ url: mcpConnections.url }).from(mcpConnections).where(eq(mcpConnections.userId, userId));
  if (mine.length >= MAX_APPS && !mine.some((c) => c.url === url.href)) {
    throw new InputError(`You can connect up to ${MAX_APPS} apps. Disconnect one first.`);
  }
  const name = clean(input.name ?? "", 40) || url.hostname.replace(/^(mcp|www|api)\./, "");
  const [row] = await db
    .insert(mcpConnections)
    .values({ userId, name, url: url.href })
    .onConflictDoUpdate({ target: [mcpConnections.userId, mcpConnections.url], set: { name } })
    .returning();
  try {
    return await open(row, origin);
  } catch (error) {
    // Don't leave an app that never worked in the list.
    if (row.tools.length === 0) await removeConnection(userId, row.id);
    throw error;
  }
}

export async function reconnect(userId: string, id: string, origin: string) {
  return open(await own(userId, id), origin);
}

/** The app sent the person back after signing in. The state must be the one this person started with. */
export async function finishSignIn(userId: string, input: { state: string; code: string | null }, origin: string): Promise<void> {
  const [row] = await getDb()
    .select()
    .from(mcpConnections)
    .where(and(eq(mcpConnections.stateHash, hashState(input.state)), eq(mcpConnections.userId, userId)));
  if (!row) throw new InputError("That sign-in is no longer valid. Start again.");
  await change(row.id, { stateHash: null });
  if (!input.code) throw new InputError(`${row.name} was not connected.`);
  const signIn = new SignIn(row, origin);
  const transport = new StreamableHTTPClientTransport(checkUrl(row.url), { authProvider: signIn, fetch: safeFetch });
  try {
    await transport.finishAuth(input.code);
  } catch (error) {
    console.error("finishing an app sign-in failed", error instanceof Error ? error.name : "unknown");
    throw new InputError(`${row.name} did not accept the sign-in. Try again.`);
  }
  await open(await own(userId, row.id), origin);
}

/** Turns an app on with the tools its owner left ticked. */
export async function turnOn(userId: string, id: string, tools: string[]): Promise<void> {
  const row = await own(userId, id);
  if (row.status === "sign_in") throw new InputError(`Sign in to ${row.name} first.`);
  await change(id, { status: "on", tools: row.tools.map((t) => ({ ...t, on: tools.includes(t.name) })) });
}

export async function removeConnection(userId: string, id: string): Promise<void> {
  await getDb().delete(mcpConnections).where(and(eq(mcpConnections.id, id), eq(mcpConnections.userId, userId)));
}

export async function listConnections(userId: string): Promise<AppView[]> {
  const rows = await getDb()
    .select()
    .from(mcpConnections)
    .where(eq(mcpConnections.userId, userId))
    .orderBy(asc(mcpConnections.createdAt));
  const stale = Date.now() - SIGN_IN_MINUTES * 60_000;
  return rows
    .filter((r) => r.tools.length > 0 || r.createdAt.getTime() > stale)
    .map((r) => ({
      id: r.id,
      name: r.name,
      host: new URL(r.url).host,
      status: r.status,
      tools: r.tools.map(({ name, title, about, asks, on }) => ({ name, title, about, asks, on })),
    }));
}

/** Everything the person has turned on. */
export async function activeConnections(userId: string): Promise<Connection[]> {
  return getDb()
    .select()
    .from(mcpConnections)
    .where(and(eq(mcpConnections.userId, userId), eq(mcpConnections.status, "on")))
    .orderBy(asc(mcpConnections.createdAt));
}

/** The app said no, so nothing happened. */
export class AppRefused extends InputError {}
/** No answer came back, so it may or may not have happened. */
export class AppSilent extends InputError {}

export async function callApp(userId: string, id: string, tool: string, args: Record<string, unknown>): Promise<string> {
  const connection = await own(userId, id);
  if (connection.status !== "on" || !connection.tools.some((t) => t.name === tool && t.on)) {
    throw new AppRefused(`That is turned off for ${connection.name}.`);
  }
  let sent = false;
  try {
    const result = await withApp(connection, new SignIn(connection), (client) => {
      sent = true;
      return client.callTool({ name: tool, arguments: args }, undefined, { timeout: 25_000 });
    });
    const parts = Array.isArray(result.content) ? result.content : [];
    const said = parts.flatMap((p) => (p.type === "text" ? [String(p.text)] : [])).join("\n");
    const text = redactPan(said || JSON.stringify(result.structuredContent ?? "")).slice(0, MAX_RESULT);
    if (result.isError) throw new AppRefused(`${connection.name} said: ${text.slice(0, 600)}`);
    return text;
  } catch (error) {
    if (error instanceof InputError) throw error;
    if (error instanceof UnauthorizedError) {
      await change(id, { status: "sign_in" });
      throw new AppRefused(`The sign-in to ${connection.name} has ended. Sign in again on the Apps page.`);
    }
    // -32001 is the SDK's own code for "no answer in time".
    if (error instanceof McpError && error.code !== -32001 && error.code !== -32000) {
      throw new AppRefused(`${connection.name} said: ${clean(redactPan(error.message), 600)}`);
    }
    console.error("a connected app failed", error instanceof Error ? error.name : "unknown");
    if (!sent) throw new AppRefused(`${connection.name} is not answering right now.`);
    throw new AppSilent(`${connection.name} did not answer.`);
  }
}
