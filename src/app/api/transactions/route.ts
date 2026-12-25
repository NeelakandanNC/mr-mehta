import type { NextRequest } from "next/server";
import { isRealDate } from "@/lib/date";
import { getUser, unauthorized } from "@/server/auth";
import { expensesOn } from "@/server/transactions";

/** What the signed-in user spent on one day. */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return unauthorized();
  const on = request.nextUrl.searchParams.get("on") ?? "";
  if (!isRealDate(on)) return Response.json({ error: "Pick a day in the calendar." }, { status: 400 });
  return Response.json({ entries: await expensesOn(user.id, on) }, { headers: { "cache-control": "no-store" } });
}
