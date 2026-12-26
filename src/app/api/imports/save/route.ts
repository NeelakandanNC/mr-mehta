import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ROW_TYPES, type RowType } from "@/lib/cards";
import { METHODS } from "@/lib/categories";
import { getUser, unauthorized } from "@/server/auth";
import { currentThread, saveMessage } from "@/server/chat";
import { saveImport } from "@/server/imports";
import { failed, problem } from "@/server/respond";

const Row = z.object({
  type: z.enum(Object.keys(ROW_TYPES) as [RowType, ...RowType[]]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().trim().min(1).max(120),
  amount: z.string().max(30),
  incoming: z.boolean(),
  category: z.string().max(40).nullable(),
  sure: z.number(),
  method: z.enum(METHODS).nullable(),
  rate: z.string().max(8),
  maturesOn: z.string().max(10),
  units: z.string().max(20),
  include: z.boolean(),
  note: z.string().max(200).nullable(),
});
const Body = z.object({
  issuer: z.string().max(60),
  rows: z.array(Row).min(1).max(300),
});

/** Saves the rows the user checked and ticked. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("Every row needs a name, a date and an amount.", 400);
  try {
    const cards = await saveImport(user.id, body.data);
    const reply = { id: randomUUID(), role: "assistant" as const, text: "", cards };
    await saveMessage({ ...reply, threadId: await currentThread(user.id), userId: user.id });
    return Response.json(reply);
  } catch (error) {
    return failed(error);
  }
}
