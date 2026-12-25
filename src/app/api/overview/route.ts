import { getUser, unauthorized } from "@/server/auth";
import { getOverview } from "@/server/overview";

export async function GET() {
  const user = await getUser();
  if (!user) return unauthorized();
  return Response.json(await getOverview(user.id), { headers: { "cache-control": "no-store" } });
}
