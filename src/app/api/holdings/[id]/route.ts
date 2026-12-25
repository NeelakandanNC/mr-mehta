import { z } from "zod";
import { getUser, unauthorized } from "@/server/auth";
import { removeLots } from "@/server/holdings";

export async function DELETE(_request: Request, { params }: RouteContext<"/api/holdings/[id]">) {
  const user = await getUser();
  if (!user) return unauthorized();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success || (await removeLots(user.id, { holdingId: id.data })) === 0) {
    return Response.json({ error: "That holding was not found." }, { status: 404 });
  }
  return Response.json({ ok: true });
}
