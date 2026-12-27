import { z } from "zod";
import { METHODS } from "@/lib/categories";
import { getUser, unauthorized } from "@/server/auth";
import { editTransaction, InputError } from "@/server/transactions";

const Patch = z.strictObject({
  kind: z.enum(["expense", "income"]).optional(),
  amount: z.string().max(80).optional(),
  date: z.string().optional(),
  merchant: z.string().max(120).nullable().optional(),
  category: z.string().max(40).optional(),
  note: z.string().max(280).nullable().optional(),
  source: z.strictObject({ method: z.enum(METHODS) }).optional(),
});

export async function PATCH(request: Request, ctx: RouteContext<"/api/transactions/[id]">) {
  const user = await getUser();
  if (!user) return unauthorized();
  const id = z.uuid().safeParse((await ctx.params).id);
  const patch = Patch.safeParse(await request.json().catch(() => null));
  if (!id.success || !patch.success) {
    return Response.json({ error: "Those changes could not be read." }, { status: 400 });
  }
  try {
    return Response.json({ entry: await editTransaction(user.id, id.data, patch.data) });
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }
}
