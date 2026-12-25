"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";

/** What people say, and the line it becomes in the book. */
const SAMPLES = [
  { lang: "ta", text: "சாப்பாட்டுக்கு 450 ரூபாய் UPI-ல கட்டினேன்", entry: "Lunch", detail: "Food, UPI", amount: "₹450" },
  { lang: "hi", text: "पेट्रोल के लिए दो हज़ार नकद दिए", entry: "Petrol", detail: "Fuel, Cash", amount: "₹2,000" },
  { lang: "en", text: "Got my 85,000 salary today", entry: "Salary", detail: "Income", amount: "₹85,000" },
];

export function LoginForm({
  googleEnabled,
  initialError,
  next,
}: {
  googleEnabled: boolean;
  initialError: string | null;
  next: string;
}) {
  const router = useRouter();
  const invited = next !== "/";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  async function google() {
    setBusy(true);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback${invited ? `?next=${encodeURIComponent(next)}` : ""}` },
    });
    if (error) {
      setError("Google sign-in is not available right now.");
      setBusy(false);
    }
  }

  async function guest() {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInAnonymously();
    if (error) {
      setError("A guest account could not be opened. Try again in a minute.");
      setBusy(false);
      return;
    }
    // Someone joining a family starts with an empty book, not made-up money.
    // The chat still works if the samples fail to load.
    if (!invited) await fetch("/api/demo/seed", { method: "POST" }).catch(() => null);
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="w-full max-w-lg">
      <h2 className="text-2xl leading-tight font-bold text-balance sm:text-3xl">Say what happened to your money. It writes itself down.</h2>
      <ul className="mt-6 flex flex-col gap-5">
        {SAMPLES.map((s) => (
          <li key={s.lang} className="last:hidden sm:last:block">
            <p lang={s.lang} className="text-xl leading-snug">&ldquo;{s.text}&rdquo;</p>
            <div className="mt-2 flex items-stretch rounded-md border border-rule bg-sheet">
              <p className="flex-1 px-4 py-2">
                {s.entry} <span className="ml-1 text-[15px] text-ink-soft">{s.detail}</span>
              </p>
              <span className="amount-rule amount flex w-32 items-center justify-end px-4 text-lg">{s.amount}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-col gap-3">
        {googleEnabled && (
          <button className="button button-cloth py-3" onClick={google} disabled={busy}>
            Continue with Google
          </button>
        )}
        <button
          className={`button py-3 ${googleEnabled ? "" : "button-cloth"}`}
          onClick={guest}
          disabled={busy}
        >
          {busy ? "Opening your book…" : invited ? "Continue as a guest" : "Try with sample data"}
        </button>
      </div>
      <p className="mt-3 text-[15px] text-ink-soft">
        {invited
          ? "You have been invited to a family. Your guest book starts empty."
          : "The guest book is private to you and filled with made-up entries."}
      </p>
      {error && (
        <p role="alert" className="mt-4 font-medium text-cloth">
          {error}
        </p>
      )}
    </div>
  );
}
