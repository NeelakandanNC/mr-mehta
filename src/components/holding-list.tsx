"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { HoldingView } from "@/lib/cards";

const TYPE = { fd: "Fixed deposit", equity: "Shares", mutual_fund: "Mutual fund", bond: "Bond" };

export function HoldingList({
  holdings,
  onRemoved,
}: {
  holdings: HoldingView[];
  onRemoved?: (id: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  async function remove(holding: HoldingView) {
    if (!confirm(`Remove ${holding.name} (${holding.value}) and its purchases from your book?`)) return;
    setError(null);
    try {
      await api(`/api/holdings/${holding.id}`, "DELETE");
      onRemoved?.(holding.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <ul className="divide-y divide-rule">
        {holdings.map((h) => (
          <li key={h.id} className="flex items-stretch">
            <div className="min-w-0 flex-1 px-4 py-3">
              <p className="font-medium break-words">{h.name}</p>
              <p className="text-[15px] text-ink-soft">
                {[TYPE[h.type] !== h.detail && h.type !== "mutual_fund" && h.type !== "equity" ? TYPE[h.type] : null, h.detail, h.platform]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {h.maturity && (
                <div className="mt-2 text-[15px]">
                  <div className="h-1.5 rounded bg-rule" role="img" aria-label={`${h.maturity.progress}% of the way to maturity`}>
                    <div className="h-full rounded bg-leaf" style={{ width: `${h.maturity.progress}%` }} />
                  </div>
                  <p className="mt-1">
                    {h.maturity.daysLeft === 0 ? `Matured on ${h.maturity.on}` : `Matures ${h.maturity.on}${h.maturity.daysLeft <= 365 ? `, in ${h.maturity.daysLeft} ${h.maturity.daysLeft === 1 ? "day" : "days"}` : ""}`}
                    {h.maturity.amount && `, for ${h.maturity.amount}`}
                  </p>
                </div>
              )}
              {h.assumptions.length > 0 && (
                <p className="mt-1 text-[15px]">
                  <span className="bg-turmeric/35 px-1">Assumed: {h.assumptions.join(". ")}.</span>
                </p>
              )}
              <details className="mt-1 text-[15px] text-ink-soft">
                <summary className="cursor-pointer hover:text-ink">
                  {h.lots.length === 1 ? "Purchase" : `${h.lots.length} purchases`}
                </summary>
                <ul className="mt-1">
                  {h.lots.map((l) => (
                    <li key={l.id}>
                      {[l.date, l.units && `${l.units} units`, l.cost, l.term].filter(Boolean).join(", ")}
                    </li>
                  ))}
                </ul>
                {onRemoved && (
                  <button className="mt-1 underline underline-offset-2 hover:text-cloth" onClick={() => remove(h)}>
                    Remove
                  </button>
                )}
              </details>
            </div>
            <div className="amount-rule flex w-[9.5rem] shrink-0 flex-col items-end px-3 py-3 text-right">
              <span className="amount text-lg">{h.value}</span>
              {h.gain ? (
                <span className={`amount text-[15px] ${h.loss ? "text-cloth" : "text-leaf"}`}>
                  {h.gain}
                  <span className="block font-normal">{h.gainPercent}</span>
                </span>
              ) : (
                <span className="text-[15px] text-ink-soft">At cost</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="px-4 py-2 font-medium text-cloth">{error}</p>}
    </>
  );
}
