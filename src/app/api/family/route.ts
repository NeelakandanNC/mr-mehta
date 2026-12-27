import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { cancelInvite, createFamily, createInvite, joinFamily, leaveFamily, setShare } from "@/server/family";
import { InputError } from "@/server/transactions";

const share = z.enum(["totals", "full"]);
const name = z.string().trim().min(1).max(40);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name, displayName: name }),
  z.object({ action: z.literal("invite") }),
  z.object({ action: z.literal("cancel_invite"), id: z.uuid() }),
  z.object({ action: z.literal("join"), token: z.string().max(100), displayName: name, share }),
  z.object({ action: z.literal("share"), share }),
  z.object({ action: z.literal("leave") }),
]);

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Fill in every field." }, { status: 400 });
  const input = body.data;
  try {
    switch (input.action) {
      case "create":
        await createFamily(user.id, input.name, input.displayName);
        break;
      case "invite":
        return Response.json({ token: await createInvite(user.id) });
      case "cancel_invite":
        await cancelInvite(user.id, input.id);
        break;
      case "join":
        await joinFamily(user.id, input.token, input.displayName, input.share);
        break;
      case "share":
        await setShare(user.id, input.share);
        break;
      case "leave":
        await leaveFamily(user.id);
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
