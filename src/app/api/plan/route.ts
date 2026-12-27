import { z } from "zod";
import { ORDERS } from "@/lib/money/plan";
import { getUser, unauthorized } from "@/server/auth";
import { removeFromPlan, saveDebt, saveDebtPlan, saveGoal } from "@/server/plan";
import { failed, problem } from "@/server/respond";

const text = z.string().trim().max(80);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("goal"), name: text.min(1), target: text.min(1), saved: text, due: text.min(1) }),
  z.object({ action: z.literal("debt"), name: text.min(1), balance: text.min(1), rate: text.min(1), monthly: text.min(1) }),
  z.object({ action: z.literal("payoff"), extra: text.optional(), order: z.enum(ORDERS).optional() }),
  z.object({ action: z.literal("remove"), kind: z.enum(["goal", "debt"]), id: z.uuid() }),
]);

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return problem("Fill in every field.", 400);
  const input = body.data;
  try {
    switch (input.action) {
      case "goal":
        await saveGoal(user.id, { ...input, saved: input.saved || "0" });
        break;
      case "debt":
        await saveDebt(user.id, input);
        break;
      case "payoff":
        await saveDebtPlan(user.id, { ...input, extra: input.extra === "" ? "0" : input.extra });
        break;
      case "remove":
        if (!(await removeFromPlan(user.id, input.kind, input.id))) return problem("That was not found.", 404);
    }
    return Response.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
