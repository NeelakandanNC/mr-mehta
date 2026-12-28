import "server-only";
import type { Card } from "@/lib/cards";
import type { ToolSpec } from "@/server/sarvam/chat";
import { InputError } from "@/server/transactions";
import { overLimit } from "@/server/usage";
import { holdAction } from "./actions";
import { activeConnections, callApp } from "./connections";

export type AppTool = {
  spec: ToolSpec;
  run: (args: Record<string, unknown>, ctx: { userId: string; onCard: (card: Card) => void }) => Promise<unknown>;
};

const MAX_TOOLS = 60;
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** What the person's connected apps can do, as tools for the model. */
export async function appTools(userId: string): Promise<{ names: string[]; tools: Map<string, AppTool> }> {
  const tools = new Map<string, AppTool>();
  const connections = await activeConnections(userId);
  for (const connection of connections) {
    for (const tool of connection.tools) {
      if (!tool.on || tools.size >= MAX_TOOLS) continue;
      const base = `app_${slug(connection.name) || "x"}_${slug(tool.name)}`.slice(0, 60);
      let name = base;
      for (let n = 2; tools.has(name); n++) name = `${base}_${n}`;
      const parameters = { ...tool.schema };
      delete parameters.$schema;
      const note = tool.asks ? "The user is shown this and must approve it before it happens. " : "";
      tools.set(name, {
        spec: {
          type: "function",
          function: { name, description: `In the user's ${connection.name} account: ${tool.title}. ${note}${tool.about}`, parameters },
        },
        run: async (args, ctx) => {
          const limit = await overLimit(userId, "app");
          if (limit) throw new InputError(limit);
          if (!tool.asks) return { from: connection.name, data: await callApp(userId, connection.id, tool.name, args) };
          const approval = await holdAction(userId, {
            connectionId: connection.id, app: connection.name, tool: tool.name, title: tool.title, args,
          });
          ctx.onCard({ type: "approval", approval });
          return { status: `Not done yet. The card shows it to the user, who must tap Approve before ${connection.name} is told.` };
        },
      });
    }
  }
  return { names: connections.map((c) => c.name), tools };
}
