import "server-only";
import { createClient } from "@/lib/supabase/server";

export type User = { id: string; isGuest: boolean };

/** The signed-in user from a verified token, or null. */
export async function getUser(): Promise<User | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) return null;
  return { id: data.claims.sub, isGuest: data.claims.is_anonymous === true };
}

export const unauthorized = () =>
  Response.json({ error: "Please sign in again." }, { status: 401 });
