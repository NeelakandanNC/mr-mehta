import "server-only";

export type SignInOptions = { google: boolean; email: boolean };

/**
 * What Supabase has switched on, so the page never offers a way in that can't work.
 * Supabase can't tell us whether its emails reach everyone, so EMAIL_SIGN_IN says that.
 */
export async function signInOptions(): Promise<SignInOptions> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 60 },
    });
    if (!response.ok) return { google: false, email: false };
    const { external } = (await response.json()) as { external?: Record<string, boolean> };
    return { google: external?.google === true, email: external?.email === true && process.env.EMAIL_SIGN_IN === "true" };
  } catch {
    return { google: false, email: false };
  }
}
