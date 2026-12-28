"use client";

import { useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { AppView } from "@/lib/cards";
import type { Props } from "./pages";

/** Finance apps that run an MCP server of their own. The addresses are theirs. */
const KNOWN = [
  { name: "Zerodha Kite", url: "https://mcp.kite.trade/mcp" },
  { name: "Upstox", url: "https://mcp.upstox.com/mcp" },
  { name: "INDmoney", url: "https://mcp.indmoney.com/mcp" },
  { name: "Dhan", url: "https://mcp.dhan.co/mcp" },
];

export function AppsPage({ data, refresh, problem }: Props & { problem?: string | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(problem ?? null);

  /** `what` names the button being waited on. */
  async function act(what: string, body: Record<string, unknown>) {
    setBusy(what);
    setError(null);
    try {
      const result = await api<{ goTo?: string | null }>("/api/connections", "POST", body);
      if (result.goTo) {
        location.assign(result.goTo); // the app's own sign-in page
        return;
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  }

  const { apps, canConnect } = data;
  const has = (url: string) => apps.some((a) => a.host === new URL(url, "https://x.invalid").host && a.status !== "sign_in");
  return (
    <>
      <header>
        <h2 className="text-3xl leading-tight font-bold [font-stretch:112%]">Your other apps</h2>
        <p className="mt-2 text-ink-soft">
          Connect your broker and ask about it in the chat. {APP_NAME} can look by himself. Anything that changes your account waits for your yes, every time.
        </p>
      </header>
      {error && <p role="alert" className="font-medium text-cloth">{error}</p>}

      {apps.length > 0 && (
        <section>
          <h3 className="mb-2 text-lg font-semibold">Connected</h3>
          <ul className="flex flex-col gap-4">
            {apps.map((app) => <AppRow key={`${app.id}${app.status}`} app={app} busy={busy} act={act} />)}
          </ul>
        </section>
      )}

      {canConnect ? (
        <section>
          <h3 className="mb-2 text-lg font-semibold">Connect an app</h3>
          <ul className="divide-y divide-rule rounded-md border border-rule bg-sheet">
            {[{ name: "Sample broker", url: "sample", about: "Made-up shares, to try this without an account" }, ...KNOWN.map((k) => ({ ...k, about: new URL(k.url).host }))]
              .filter((k) => (k.url === "sample" ? !apps.some((a) => a.name === "Sample broker" && a.status !== "sign_in") : !has(k.url)))
              .map((k) => (
                <li key={k.name} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{k.name}</p>
                    <p className="text-[15px] break-words text-ink-soft">{k.about}</p>
                  </div>
                  <button
                    className="button shrink-0"
                    aria-label={`Connect ${k.name}`}
                    disabled={busy !== null}
                    onClick={() => void act(k.name, { action: "add", name: k.name, url: k.url === "sample" ? `${location.origin}/api/sample-broker` : k.url })}
                  >
                    {busy === k.name ? "Connecting…" : "Connect"}
                  </button>
                </li>
              ))}
          </ul>
          <form
            className="mt-4 flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void act("other", { action: "add", url: new FormData(event.currentTarget).get("url") });
            }}
          >
            <label className="min-w-0 flex-1 text-[15px]">
              Any other app with an MCP address
              <input name="url" type="url" inputMode="url" className="field mt-1" placeholder="https://" required />
            </label>
            <button className="button button-cloth" disabled={busy !== null}>{busy === "other" ? "Connecting…" : "Connect"}</button>
          </form>
          <p className="mt-3 text-[15px] text-ink-soft">
            You sign in on the app&apos;s own page, and {APP_NAME} never sees your password. Connect only apps you trust. What they send is read by Sarvam to answer you.
          </p>
        </section>
      ) : (
        <p>Connecting apps is not switched on for this site yet.</p>
      )}
    </>
  );
}

function AppRow({ app, busy, act }: { app: AppView; busy: string | null; act: (what: string, body: Record<string, unknown>) => Promise<void> }) {
  const [picked, setPicked] = useState(app.tools.filter((t) => t.on).map((t) => t.name));
  const [choosing, setChoosing] = useState(app.status === "review");
  const groups = [
    { title: "Can look by himself", tools: app.tools.filter((t) => !t.asks) },
    { title: "Asks you first, every time", tools: app.tools.filter((t) => t.asks) },
  ];
  const state = {
    sign_in: "Not signed in",
    review: "Signed in. Choose what to allow, then turn it on.",
    on: `On, with ${app.tools.filter((t) => t.on).length} of ${app.tools.length} abilities`,
  }[app.status];
  return (
    <li className="rounded-md border border-rule bg-sheet">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium break-words">{app.name}</p>
          <p className="text-[15px] text-ink-soft">{state}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {app.status === "sign_in" && (
            <button className="button button-cloth" disabled={busy !== null} onClick={() => void act(app.id, { action: "sign_in", id: app.id })}>Sign in</button>
          )}
          {app.status === "on" && <button className="button" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>Abilities</button>}
          <button
            className="button"
            disabled={busy !== null}
            onClick={() => confirm(`Disconnect ${app.name}?`) && void act(app.id, { action: "remove", id: app.id })}
          >
            Disconnect
          </button>
        </div>
      </div>
      {choosing && app.status !== "sign_in" && (
        <form
          className="border-t border-rule px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void act(app.id, { action: "turn_on", id: app.id, tools: picked });
          }}
        >
          {groups.filter((g) => g.tools.length > 0).map((group) => (
            <fieldset key={group.title} className="mb-4">
              <legend className="font-semibold">{group.title}</legend>
              {group.tools.map((tool) => (
                <label key={tool.name} className="mt-2 flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-cloth"
                    checked={picked.includes(tool.name)}
                    onChange={(e) => setPicked((all) => (e.target.checked ? [...all, tool.name] : all.filter((n) => n !== tool.name)))}
                  />
                  <span className="min-w-0">
                    {tool.title}
                    <span className="line-clamp-2 text-[15px] break-words text-ink-soft">{tool.about}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          <button className="button button-cloth" disabled={busy !== null || picked.length === 0}>
            {app.status === "on" ? "Save" : `Turn on ${app.name}`}
          </button>
        </form>
      )}
    </li>
  );
}
