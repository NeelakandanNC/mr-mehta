"use client";

import { useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { ApprovalView } from "@/lib/cards";
import type { SpokenReply } from "./call-card";

const OUTCOME: Record<ApprovalView["status"], string> = {
  waiting: "",
  running: "Sent. Check the app for what happened.",
  done: "Approved and sent.",
  failed: "The app refused this. Nothing was changed.",
  unclear: "The app did not answer. Check there before trying again.",
  declined: "You said no. Nothing was sent.",
  expired: "This can no longer be approved. Ask for it again.",
};

/** One action in a connected app, exactly as it will be sent, waiting for a yes. */
export function ApprovalCard({
  approval: first,
  onReply,
}: {
  approval: ApprovalView;
  onReply: (reply: SpokenReply) => void;
}) {
  const [approval, setApproval] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(value: "approve" | "decline") {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ approval: ApprovalView; reply?: SpokenReply }>("/api/connections/actions", "POST", { id: approval.id, answer: value });
      setApproval(result.approval);
      if (result.reply) onReply(result.reply);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const waiting = approval.status === "waiting";
  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={`${approval.title} in ${approval.app}`}>
      <header className="border-b border-rule px-4 py-3">
        <h3 className="font-semibold break-words">{approval.title}</h3>
        <p className="text-[15px] text-ink-soft">In your {approval.app} account</p>
      </header>
      <dl className="divide-y divide-rule">
        {approval.details.map((d) => (
          <div key={d.label} className="flex items-baseline justify-between gap-4 px-4 py-2">
            <dt className="text-ink-soft">{d.label}</dt>
            <dd className="min-w-0 text-right font-semibold break-words">{d.value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-rule px-4 py-3">
        {waiting ? (
          <>
            <p className="mb-3 text-[15px] text-ink-soft">
              Nothing has been sent yet. {APP_NAME} does what you ask here and does not recommend it.
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="button button-cloth" disabled={busy} onClick={() => void answer("approve")}>
                {busy ? "One moment…" : "Approve"}
              </button>
              <button className="button" disabled={busy} onClick={() => void answer("decline")}>Don&apos;t do this</button>
            </div>
          </>
        ) : (
          <p role="status" className="font-medium">{OUTCOME[approval.status]}</p>
        )}
        {error && <p role="alert" className="mt-2 font-medium text-cloth">{error}</p>}
      </div>
    </section>
  );
}
