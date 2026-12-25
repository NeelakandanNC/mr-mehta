import { getUser, unauthorized } from "@/server/auth";
import { seedDemo } from "@/server/demo";

/** Sample data is for guests only, never for a real account. */
export async function POST() {
  const user = await getUser();
  if (!user) return unauthorized();
  if (!user.isGuest) return Response.json({ error: "Only for guests." }, { status: 403 });
  await seedDemo(user.id);
  return Response.json({ ok: true });
}
