"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";

function explain(code: string | undefined, status: number | undefined): string {
  if (code === "otp_expired") return "That code is wrong or has expired. Check it, or ask for a new one.";
  if (code === "email_address_invalid" || code === "validation_failed") return "Check the email address and try again.";
  if (code === "email_address_not_authorized") return "Email sign-in isn't open to everyone yet. You can use a guest book for now.";
  if (status === 429) return "Too many tries. Wait a minute and try again.";
  return "That didn't work. Try again in a minute.";
}

/** Signs in with a link or code sent by email, so there is no password to make or lose. */
export function EmailSignIn({ next, main }: { next: string; main: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, "");
    setBusy(true);
    setError(null);
    const { auth } = createClient();
    const { error } = sent
      ? await auth.verifyOtp({ email, token: code, type: "email" })
      : await auth.signInWithOtp({
          email,
          options: { emailRedirectTo: `${location.origin}/auth/callback${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}` },
        });
    if (error) {
      setError(explain(error.code, error.status));
    } else if (sent) {
      router.replace(next);
      router.refresh();
      return;
    } else {
      setSent(true);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {sent ? (
        <label className="font-medium">
          Email sent to {email}
          <span className="block font-normal text-ink-soft">Open the link in this browser. If it shows a code, type it here.</span>
          <input key="code" name="code" className="field mt-1 text-lg font-normal tabular-nums" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,12}" title="The numbers from the email" required autoFocus />
        </label>
      ) : (
        <label className="font-medium">
          Email
          <input key="email" type="email" className="field mt-1 font-normal" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} required />
        </label>
      )}
      <button className={`button py-3 ${main || sent ? "button-cloth" : ""}`} disabled={busy}>
        {sent ? (busy ? "Checking…" : "Sign in") : busy ? "Sending…" : "Continue with email"}
      </button>
      {sent && (
        <button type="button" className="self-start text-[15px] underline" onClick={() => { setSent(false); setError(null); }}>
          Use another email or send it again
        </button>
      )}
      {error && <p role="alert" className="font-medium text-cloth">{error}</p>}
    </form>
  );
}
