import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { addConnection, reconnect, removeConnection, turnOn } from "@/server/mcp/connections";
import { failed, problem } from "@/server/respond";
import { overLimit } from "@/server/usage";

export const maxDuration = 60;

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), url: z.string().trim().min(1).max(500), name: z.string().max(40).optional() }),
  z.object({ action: z.literal("sign_in"), id: z.uuid() }),
  z.object({ action: z.literal("turn_on"), id: z.uuid(), tools: z.array(z.string().max(200)).min(1).max(100) }),
  z.object({ action: z.literal("remove"), id: z.uuid() }),
]);

/** Connects, signs in to, turns on or removes another app. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("Paste the app's full address, starting with https://", 400);
  const input = body.data;
  const { origin } = new URL(request.url);
  try {
    if (input.action === "add" || input.action === "sign_in") {
      const limit = await overLimit(user.id, "connect");
      if (limit) return problem(limit, 429);
      return Response.json(
        input.action === "add" ? await addConnection(user.id, input, origin) : await reconnect(user.id, input.id, origin),
      );
    }
    if (input.action === "turn_on") await turnOn(user.id, input.id, input.tools);
    else await removeConnection(user.id, input.id);
    return Response.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
