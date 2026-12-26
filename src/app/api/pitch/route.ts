import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { currentThread, saveMessage } from "@/server/chat";
import { checkPitch } from "@/server/pitch";
import { failed, problem } from "@/server/respond";
import { overLimit } from "@/server/usage";

export const maxDuration = 60;

const Body = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(4000),
  language: z.string().max(10).nullish(),
});

/** Checks what a caller tried to sell. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("Tell me what the caller said.", 400);
  const { id, text, language } = body.data;
  const limit = await overLimit(user.id, "pitch");
  if (limit) return problem(limit, 429);
  try {
    const pitch = await checkPitch(text, language);
    const mine = { threadId: await currentThread(user.id), userId: user.id };
    if (!(await saveMessage({ ...mine, id, role: "user", text, cards: [] }))) {
      return problem("That message was already sent.", 409);
    }
    const reply = { id: randomUUID(), role: "assistant" as const, text: "", cards: [{ type: "pitch" as const, pitch }] };
    await saveMessage({ ...mine, ...reply });
    return Response.json(reply);
  } catch (error) {
    return failed(error);
  }
}
