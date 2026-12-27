import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { removeProfile, saveProfile } from "@/server/profile";
import { failed, problem } from "@/server/respond";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), name: z.string().trim().min(1).max(40), showAmounts: z.boolean() }),
  z.object({ action: z.literal("off") }),
]);

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("Enter the name to show.", 400);
  try {
    if (body.data.action === "off") await removeProfile(user.id);
    else await saveProfile(user.id, body.data);
    return Response.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
