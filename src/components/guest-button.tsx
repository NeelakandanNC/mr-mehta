"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";

/** Opens a private guest book. It is filled with made-up entries unless `empty` is set. */
export function GuestButton({ children, className, next = "/", empty = false }: { children: string; className: string; next?: string; empty?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInAnonymously();
    if (error) {
      setError("A guest account could not be opened. Try again in a minute.");
      setBusy(false);
      return;
    }
    // The chat still works if the samples fail to load.
    if (!empty) await fetch("/api/demo/seed", { method: "POST" }).catch(() => null);
    router.replace(next);
    router.refresh();
  }

  return (
    <>
      <button className={className} onClick={open} disabled={busy}>
        {busy ? "Opening your book…" : children}
      </button>
      {error && (
        <p role="alert" className="font-medium">
          {error}
        </p>
      )}
    </>
  );
}
