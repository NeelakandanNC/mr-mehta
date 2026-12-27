"use client";

import { useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { Overview } from "@/lib/cards";

/** Turns the public page on and off, and chooses between percentages and amounts. */
export function ProfileSharing({ profile, refresh }: { profile: Overview["profile"]; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/profile", "POST", body);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const problem = error && <p role="alert" className="mt-2 font-medium text-cloth">{error}</p>;

  if (!profile) {
    return (
      <>
        <p className="mb-3 text-ink-soft">
          Investing is worth showing off too. Make a page with your growth, your mix and your achievements. It shows percentages, never rupees, unless you choose to.
        </p>
        <form
          className="flex max-w-md items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "save", name: new FormData(event.currentTarget).get("name"), showAmounts: false });
          }}
        >
          <label className="flex-1 text-[15px]">Name to show<input name="name" className="field mt-1" maxLength={40} required /></label>
          <button className="button button-cloth" disabled={busy}>Make my page</button>
        </form>
        <p className="mt-2 text-[15px] text-ink-soft">Anyone with the link can see it. The names of your shares and funds are never shown.</p>
        {problem}
      </>
    );
  }

  const path = `/p/${profile.slug}`;
  const { name, showAmounts } = profile.view;
  async function share() {
    const url = location.origin + path;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: `${name} on ${APP_NAME}`, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError(`Copy this link: ${url}`));
  }
  return (
    <>
      <fieldset disabled={busy}>
        <legend className="text-[15px]">Show my numbers as</legend>
        <div className="mt-1 flex gap-6">
          {([[false, "Percentages"], [true, "Actual amounts"]] as const).map(([value, title]) => (
            <label key={title} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="showAmounts" className="size-4 accent-cloth" checked={showAmounts === value} onChange={() => void act({ action: "save", name, showAmounts: value })} />
              {title}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="button button-cloth" onClick={share}>{copied ? "Link copied" : "Share my page"}</button>
        <a className="button" href={path} target="_blank" rel="noreferrer">See it</a>
        <button className="ml-2 text-[15px] text-ink-soft underline underline-offset-2 hover:text-cloth" disabled={busy} onClick={() => { setCopied(false); void act({ action: "off" }); }}>
          Turn it off
        </button>
      </div>
      <p className="mt-2 text-[15px] text-ink-soft">Anyone with the link sees this as {name}. Turning it off stops the link for good.</p>
      {problem}
    </>
  );
}
