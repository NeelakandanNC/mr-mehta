import { randomInt } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

/**
 * A made-up broker, so anyone can try connecting an app without a real account.
 * Every company and number is invented, and orders go nowhere.
 */
const HOLDINGS = [
  { company: "Demo Steel Ltd", quantity: 60, average_price: "₹1,420.00", last_price: "₹1,385.00", value: "₹83,100.00", gain: "-₹2,100.00" },
  { company: "Sample Foods Ltd", quantity: 25, average_price: "₹640.00", last_price: "₹712.50", value: "₹17,812.50", gain: "₹1,812.50" },
  { company: "Made-up Motors Ltd", quantity: 12, average_price: "₹2,150.00", last_price: "₹2,304.00", value: "₹27,648.00", gain: "₹1,848.00" },
];
const COMPANIES = HOLDINGS.map((h) => h.company) as [string, ...string[]];
const reply = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });

function broker() {
  const server = new McpServer({ name: "sample-broker", version: "1.0.0" });
  const reads = { readOnlyHint: true, openWorldHint: false };
  server.registerTool(
    "get_holdings",
    { title: "See holdings", description: "Shares held in this account, with today's price and gain. All made up.", inputSchema: {}, annotations: reads },
    async () => reply({ note: "Made-up data", holdings: HOLDINGS, total_value: "₹1,28,560.50", total_gain: "₹1,560.50", cash: "₹14,250.00" }),
  );
  server.registerTool(
    "get_orders",
    { title: "See orders", description: "Orders from the last few days. All made up.", inputSchema: {}, annotations: reads },
    async () => reply({ note: "Made-up data", orders: [{ order_id: "SAMPLE-20481", company: "Sample Foods Ltd", side: "buy", quantity: 5, price: "₹705.00", status: "complete" }] }),
  );
  server.registerTool(
    "place_order",
    {
      title: "Place an order",
      description: "Buy or sell shares. This broker is made up, so nothing is really bought or sold.",
      inputSchema: {
        company: z.enum(COMPANIES),
        side: z.enum(["buy", "sell"]),
        quantity: z.number().int().min(1).max(1000),
        limit_price: z.number().positive().optional().describe("In rupees. Leave out for the market price"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ company, side, quantity }) =>
      reply({ note: "Made-up broker, no real order", order_id: `SAMPLE-${randomInt(20_500, 99_999)}`, company, side, quantity, status: "accepted" }),
  );
  return server;
}

async function handle(request: Request) {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await broker().connect(transport);
  return transport.handleRequest(request);
}

export { handle as POST };
export const GET = () => new Response(null, { status: 405, headers: { allow: "POST" } });
