import { NextResponse } from "next/server";
import { getUser } from "@/server/auth";
import { finishSignIn } from "@/server/mcp/connections";
import { InputError } from "@/server/transactions";

export const maxDuration = 60;

/** Where an app sends someone back after they sign in to it. */
export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);
  const home = new URL("/?page=apps", origin);
  try {
    await finishSignIn(user.id, { state: searchParams.get("state") ?? "", code: searchParams.get("code") }, origin);
  } catch (error) {
    if (!(error instanceof InputError)) console.error("app sign-in failed", error instanceof Error ? error.name : "unknown");
    home.searchParams.set("app_error", "1");
  }
  return NextResponse.redirect(home);
}
