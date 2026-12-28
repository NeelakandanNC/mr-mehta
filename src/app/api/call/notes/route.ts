import { z } from "zod";
import { redact } from "@/lib/redact";
import { explain } from "@/server/agent/explain";
import { getUser, unauthorized } from "@/server/auth";
import { lastWords, saveReply } from "@/server/chat";
import { failed, problem } from "@/server/respond";
import { overLimit } from "@/server/usage";
import { callTranscript } from "@/server/voice-agent";

export const maxDuration = 90;

const Body = z.object({
  institution: z.string().trim().min(1).max(60),
  call: z.string().min(1).max(200),
});

const WAIT_MS = 3_000;
const TRIES = 17;

/** Notes from a finished call. What was said is shown once and not saved here. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("That call could not be found.", 400);
  const limit = await overLimit(user.id, "chat");
  if (limit) return problem(limit, 429);
  const { institution, call } = body.data;
  try {
    let lines = null;
    for (let i = 0; i < TRIES && !lines; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      lines = await callTranscript(user.id, call);
    }
    if (!lines) return problem("Sarvam is still writing up the call. Try again in a minute.", 503);
    const said = lines.map((l) => ({ who: l.role === "agent" ? "agent" : "bank", text: redact(l.text) }));
    if (!said.some((l) => l.who === "bank")) return Response.json({ said, reply: null });
    const notes = await explain({
      task: `The data is what was said on a call to ${institution}, made for the user. Tell the user what ${institution} answered, then what is still not answered. At most 5 short lines, each on its own line. Do not mention anything ${institution} did not say.`,
      data: said.map((l) => `${l.who === "agent" ? "Caller" : institution}: ${l.text}`).join("\n").slice(0, 12_000),
      userWrote: await lastWords(user.id),
    });
    return Response.json({ said, reply: notes && (await saveReply(user.id, notes)) });
  } catch (error) {
    return failed(error);
  }
}
