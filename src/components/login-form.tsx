"use client";

import Link from "next/link";
import { useState } from "react";
import { SAMPLES } from "@/lib/samples";
import { createClient } from "@/lib/supabase/browser";
import { EmailSignIn } from "./email-sign-in";
import { GuestButton } from "./guest-button";

export function LoginForm({
  options,
  initialError,
  next,
}: {
  options: { google: boolean; email: boolean };
  initialError: string | null;
  next: string;
}) {
  const invited = next !== "/";
  const canSignIn = options.google || options.email;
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

  return (
    <div className="w-full max-w-lg">
      <h2 className="text-2xl leading-tight font-bold text-balance sm:text-3xl">Say what happened to your money. It writes itself down.</h2>
      <ul className="mt-6 flex flex-col gap-5">
        {SAMPLES.slice(0, canSignIn ? 1 : undefined).map((s) => (
          <li key={s.lang} className={canSignIn ? undefined : "last:hidden sm:last:block"}>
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
        {options.google && (
          <button className="button button-cloth py-3" onClick={google} disabled={busy}>
            Continue with Google
          </button>
        )}
        {options.email && <EmailSignIn next={next} main={!options.google} />}
        {canSignIn && <hr className="my-2 border-rule" />}
        <GuestButton className={`button py-3 ${canSignIn ? "" : "button-cloth"}`} next={next} empty={invited}>
          {invited ? "Continue as a guest" : "Try with sample data"}
        </GuestButton>
      </div>
      <p className="mt-3 text-[15px] text-ink-soft">
        {invited
          ? "You have been invited to a family. Your guest book starts empty."
          : "The guest book is private to you and filled with made-up entries."}{" "}
        <Link href="/privacy" className="underline">Privacy</Link>
      </p>
      {error && (
        <p role="alert" className="mt-4 font-medium text-cloth">
          {error}
        </p>
      )}
    </div>
  );
}
