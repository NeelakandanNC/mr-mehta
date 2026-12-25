"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { ShareChoice } from "./share-choice";

export function JoinForm({ token }: { token: string }) {
  const router = useRouter();
  const [share, setShare] = useState<"totals" | "full">("totals");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = new FormData(event.currentTarget).get("name");
    setBusy(true);
    setError(null);
    try {
      await api("/api/family", "POST", { action: "join", token, displayName, share });
      router.replace("/?page=family");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={join} className="mt-8 flex flex-col gap-6">
      <label className="font-semibold">
        Your name in the family
        <input name="name" className="field mt-1 font-normal" maxLength={40} required />
      </label>
      <ShareChoice value={share} onChange={setShare} />
      <button className="button button-cloth py-3" disabled={busy}>
        Join family
      </button>
      {error && <p role="alert" className="font-medium text-cloth">{error}</p>}
    </form>
  );
}
