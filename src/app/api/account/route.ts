import { eq } from "drizzle-orm";
import { authUsers } from "drizzle-orm/supabase";
import { getDb } from "@/db";
import { getUser, unauthorized } from "@/server/auth";

/** Deletes the signed-in person and, through the foreign keys, everything they saved. */
export async function DELETE() {
  const user = await getUser();
  if (!user) return unauthorized();
  await getDb().delete(authUsers).where(eq(authUsers.id, user.id));
  return Response.json({ ok: true });
}
