import { redirect } from "next/navigation";
import { nextPath } from "@/lib/next-path";
import { createClient } from "@/lib/supabase/server";

/** Google and the link in the sign-in email send people back here with a one-time code. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  let signedIn = false;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    signedIn = !error;
  }
  redirect(signedIn ? nextPath(params.get("next")) : "/login?error=signin");
}
