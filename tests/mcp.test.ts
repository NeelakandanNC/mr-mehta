import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, deleteUsers } from "./db";
import { POST as sampleBroker } from "@/app/api/sample-broker/route";
import { getDb } from "@/db";
import { mcpActions, mcpConnections } from "@/db/schema";
import type { Card } from "@/lib/cards";
import { runTool, type ToolContext } from "@/server/agent/tools";
import { approveAction, declineAction, describeArgs } from "@/server/mcp/actions";
import { appTools } from "@/server/mcp/agent-tools";
import { addConnection, finishSignIn, listConnections, reconnect, removeConnection, turnOn } from "@/server/mcp/connections";
import { checkUrl, isPublicAddress } from "@/server/mcp/net";
import { seal, unseal } from "@/server/mcp/vault";
import { recentEntries } from "@/server/transactions";

/** A stand-in broker. Paths under /locked need a sign-in first. */
let server: Server;
let base: string;
let calls: string[];
let expectedToken: string;
let hang = false;

const read = async (req: Readable) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
};

beforeAll(async () => {
  vi.stubEnv("MCP_ALLOW_LOCAL", "true");
  vi.stubEnv("CONNECTIONS_KEY", Buffer.alloc(32, 7).toString("base64"));
  server = createServer(async (req, res) => {
    const body = await read(req);
    const json = (value: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    };
    const { pathname } = new URL(req.url!, base);
    if (pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json({ resource: `${base}/locked`, authorization_servers: [base] });
    }
    if (pathname.startsWith("/.well-known/oauth-authorization-server")) {
      return json({
        issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`,
        response_types_supported: ["code"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (pathname === "/register") return json({ ...JSON.parse(body), client_id: "client-1" }, 201);
    if (pathname === "/token") {
      if (new URLSearchParams(body).get("code") !== "good") return json({ error: "invalid_grant" }, 400);
      return json({ access_token: expectedToken, token_type: "Bearer" });
    }
    if (pathname === "/locked" && req.headers.authorization !== `Bearer ${expectedToken}`) {
      res.writeHead(401, { "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` });
      return res.end();
    }
    if (!["/open", "/locked"].includes(pathname)) return res.writeHead(404).end();
    if (body.includes('"tools/call"')) {
      calls.push(JSON.parse(body).params.name);
      if (hang) return req.socket.destroy();
    }
    const headers = new Headers(Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === "string"));
    const answer = await sampleBroker(new Request(base + pathname, { method: req.method, headers, ...(body && { body }) }));
    res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

let user: string;
let cards: Card[];
beforeEach(async () => {
  user = await createUser();
  cards = [];
  calls = [];
  hang = false;
  expectedToken = randomUUID();
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  vi.unstubAllEnvs();
  await deleteUsers();
  server.close();
});

const context = async (userId = user): Promise<ToolContext> => ({
  userId, batchId: randomUUID(), entryMethod: "text", today: "2026-12-28", saved: new Set(),
  onCard: (card) => cards.push(card), apps: (await appTools(userId)).tools,
});

async function connect(tools = ["get_holdings", "get_orders", "place_order"]) {
  expect(await addConnection(user, { url: `${base}/open`, name: "Test broker" }, "http://localhost:3000")).toEqual({ goTo: null });
  const [app] = await listConnections(user);
  await turnOn(user, app.id, tools);
  return app;
}
const order = { company: "Demo Steel Ltd", side: "buy", quantity: 5 };
async function askToOrder() {
  const said = await runTool("app_test_broker_place_order", JSON.stringify(order), await context());
  const card = cards.at(-1);
  if (card?.type !== "approval") throw new Error("no approval card");
  return { approval: card.approval, said };
}

describe("addresses an app may have", () => {
  it("refuses private, local and disguised addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "not-an-ip"]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    for (const a of ["104.18.12.34", "2606:4700::6812:c22"]) expect(isPublicAddress(a), a).toBe(true);
  });

  it("takes only plain https addresses", () => {
    vi.stubEnv("MCP_ALLOW_LOCAL", "");
    for (const u of ["http://mcp.kite.trade/mcp", "https://127.0.0.1/mcp", "https://[::1]/mcp", "https://2130706433/", "https://localhost:8443/mcp", "https://a:b@example.com/", "javascript:alert(1)", "file:///etc/passwd", "nonsense"]) {
      expect(() => checkUrl(u), u).toThrow();
    }
    expect(checkUrl(" https://mcp.kite.trade/mcp ").href).toBe("https://mcp.kite.trade/mcp");
    vi.stubEnv("MCP_ALLOW_LOCAL", "true");
  });

  it("refuses a name that leads to a private address", async () => {
    vi.stubEnv("MCP_ALLOW_LOCAL", "");
    await expect(addConnection(user, { url: "https://localhost/mcp" }, "http://localhost:3000")).rejects.toThrow();
    expect(await listConnections(user)).toEqual([]);
    vi.stubEnv("MCP_ALLOW_LOCAL", "true");
  });
});

describe("the vault", () => {
  it("opens only for the connection it was sealed for", () => {
    const sealed = seal({ token: "secret-token" }, "one");
    expect(sealed).not.toContain("secret-token");
    expect(unseal(sealed, "one")).toEqual({ token: "secret-token" });
    expect(unseal(sealed, "two")).toBeNull();
    const bytes = Buffer.from(sealed, "base64");
    bytes[bytes.length - 1] ^= 1;
    expect(unseal(bytes.toString("base64"), "one")).toBeNull();
  });
});

describe("connecting an app", () => {
  it("gives the model nothing until the owner turns it on", async () => {
    await addConnection(user, { url: `${base}/open`, name: "Test broker" }, "http://localhost:3000");
    const [app] = await listConnections(user);
    expect(app.status).toBe("review");
    expect(app.tools.map((t) => [t.name, t.asks])).toEqual([["get_holdings", false], ["get_orders", false], ["place_order", true]]);
    expect((await appTools(user)).tools.size).toBe(0);
    await turnOn(user, app.id, ["get_holdings"]);
    expect([...(await appTools(user)).tools.keys()]).toEqual(["app_test_broker_get_holdings"]);
  });

  it("signs in on the app's own page and keeps the token encrypted", async () => {
    const { goTo } = await addConnection(user, { url: `${base}/locked`, name: "Locked" }, "http://localhost:3000");
    const url = new URL(goTo!);
    expect(url.pathname).toBe("/authorize");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const state = url.searchParams.get("state")!;

    const stranger = await createUser();
    await expect(finishSignIn(stranger, { state, code: "good" }, "http://localhost:3000")).rejects.toThrow("no longer valid");
    await finishSignIn(user, { state, code: "good" }, "http://localhost:3000");
    await expect(finishSignIn(user, { state, code: "good" }, "http://localhost:3000")).rejects.toThrow("no longer valid");

    const [app] = await listConnections(user);
    expect(app.status).toBe("review");
    const [row] = await getDb().select().from(mcpConnections).where(eq(mcpConnections.id, app.id));
    expect(JSON.stringify(row)).not.toContain(expectedToken);

    await turnOn(user, app.id, ["get_holdings"]);
    expect(await runTool("app_locked_get_holdings", "{}", await context())).toContain("Demo Steel Ltd");
    expectedToken = randomUUID(); // the app ends the session
    expect(await runTool("app_locked_get_holdings", "{}", await context())).toContain("Sign in again");
    expect((await listConnections(user))[0].status).toBe("sign_in");
    expect((await reconnect(user, app.id, "http://localhost:3000")).goTo).toContain("/authorize");
  });

  it("forgets an app that is not an MCP server", async () => {
    await expect(addConnection(user, { url: `${base}/nothing` }, "http://localhost:3000")).rejects.toThrow("did not answer as an MCP server");
    expect(await listConnections(user)).toEqual([]);
  });

  it("is out of reach for anyone else", async () => {
    const app = await connect();
    const stranger = await createUser();
    expect(await listConnections(stranger)).toEqual([]);
    expect((await appTools(stranger)).tools.size).toBe(0);
    await expect(turnOn(stranger, app.id, ["place_order"])).rejects.toThrow("no longer connected");
    await removeConnection(stranger, app.id);
    expect(await listConnections(user)).toHaveLength(1);
  });
});

describe("acting in an app", () => {
  it("reads by itself", async () => {
    await connect();
    expect(await runTool("app_test_broker_get_holdings", "{}", await context())).toContain("₹1,28,560.50");
    expect(cards).toEqual([]);
  });

  it("sends nothing until the owner approves, then sends it once", async () => {
    await connect();
    const { approval, said } = await askToOrder();
    expect(said).toContain("Not done yet");
    expect(calls).toEqual([]);
    expect(approval.details).toHaveLength(3);
    expect(approval.details).toEqual(expect.arrayContaining([
      { label: "Company", value: "Demo Steel Ltd" }, { label: "Side", value: "buy" }, { label: "Quantity", value: "5" },
    ]));

    const twice = await Promise.allSettled([approveAction(user, approval.id), approveAction(user, approval.id)]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(calls).toEqual(["place_order"]);
  });

  it("lets nobody else answer, and no is final", async () => {
    await connect();
    const { approval } = await askToOrder();
    const stranger = await createUser();
    await expect(approveAction(stranger, approval.id)).rejects.toThrow("no longer exists");
    expect((await declineAction(user, approval.id)).status).toBe("declined");
    await expect(approveAction(user, approval.id)).rejects.toThrow("already answered");
    expect(calls).toEqual([]);
  });

  it("stops accepting a yes after 30 minutes", async () => {
    await connect();
    const { approval } = await askToOrder();
    await getDb().update(mcpActions).set({ createdAt: new Date(Date.now() - 31 * 60_000) }).where(eq(mcpActions.id, approval.id));
    await expect(approveAction(user, approval.id)).rejects.toThrow("30 minutes");
    expect(calls).toEqual([]);
  });

  it("does not run something turned off after it was asked for", async () => {
    const app = await connect();
    const { approval } = await askToOrder();
    await turnOn(user, app.id, ["get_holdings"]);
    expect((await approveAction(user, approval.id)).approval.status).toBe("failed");
    expect(calls).toEqual([]);
  });

  it("never claims to know what happened when the app goes silent", async () => {
    await connect();
    const { approval } = await askToOrder();
    hang = true;
    expect((await approveAction(user, approval.id)).approval.status).toBe("unclear");
  });

  it("never lets an app's words change the book", async () => {
    await connect();
    const ctx = await context();
    await runTool("app_test_broker_get_holdings", "{}", ctx);
    const said = await runTool("add_transactions", JSON.stringify({ entries: [{ kind: "expense", amount: "450", category: "food" }] }), ctx);
    expect(said).toContain("Nothing was saved");
    expect(await recentEntries(user, 5)).toEqual([]);
  });

  it("shows nested values too", () => {
    expect(describeArgs({ order: { price: 10, tags: ["a"] }, dry_run: false })).toEqual([
      { label: "Order, price", value: "10" }, { label: "Order, tags", value: '["a"]' }, { label: "Dry run", value: "false" },
    ]);
  });
});
