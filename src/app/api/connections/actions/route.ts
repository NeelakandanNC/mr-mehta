import { z } from "zod";
import { explain } from "@/server/agent/explain";
import { getUser, unauthorized } from "@/server/auth";
import { lastWords, saveReply } from "@/server/chat";
import { approveAction, declineAction } from "@/server/mcp/actions";
import { failed, problem } from "@/server/respond";
import { overLimit } from "@/server/usage";

export const maxDuration = 90;

const Body = z.object({ id: z.uuid(), answer: z.enum(["approve", "decline"]) });

/** The owner's yes or no to one held action. Only the id is taken from the browser. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("That request could not be read.", 400);
  try {
    if (body.data.answer === "decline") return Response.json({ approval: await declineAction(user.id, body.data.id) });
    const limit = await overLimit(user.id, "app");
    if (limit) return problem(limit, 429);
    const { approval, said } = await approveAction(user.id, body.data.id);
    const { app, title, status } = approval;
    // A failure is told in fixed words, so it can't be softened into a success.
    const text =
      status === "failed" ? `${said} Nothing was changed.`
      : status === "unclear" ? `${app} did not answer, so this may or may not have gone through. Check in ${app} before trying again.`
      : ((await explain({
          task: `The user approved "${title}" in their ${app} account. The data is what ${app} answered. Tell them what ${app} says happened, in at most 2 short sentences.`,
          data: said,
          userWrote: await lastWords(user.id),
        })) ?? `${app} accepted this. Its answer: ${said.slice(0, 300)}`);
    return Response.json({ approval, reply: await saveReply(user.id, text) });
  } catch (error) {
    return failed(error);
  }
}
