import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { undo } from "@/server/transactions";

const Body = z.union([z.strictObject({ id: z.uuid() }), z.strictObject({ batchId: z.uuid() })]);

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Nothing to undo." }, { status: 400 });
  return Response.json({ entries: await undo(user.id, body.data) });
}
