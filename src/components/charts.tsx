"use client";

import { useState } from "react";
import type { MonthBar, PortfolioView, SpendingView } from "@/lib/cards";

/** One colour each for money out and money in, everywhere in the book. */
const FLOW = { expense: "bg-cloth", income: "bg-leaf" };

export function CategoryBars({ data }: { data: SpendingView }) {
  const [active, setActive] = useState<string | null>(null);
  return (
    <ul>
      {data.categories.map((c) => (
        <li
          key={c.category}
          tabIndex={0}
          className="relative grid grid-cols-[6.5rem_1fr] items-center gap-3 rounded py-1.5 sm:grid-cols-[8.5rem_1fr]"
          onPointerEnter={() => setActive(c.category)}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(c.category)}
          onBlur={() => setActive(null)}
        >
          <span className="text-[15px]">{c.label}</span>
          <span className="flex items-center gap-2 border-l border-ink-soft/40">
            {/* 7rem is kept free for the amount at the tip of the longest bar. */}
            <span
              className={`h-4 shrink-0 rounded-r transition-[width] duration-500 ${FLOW[data.kind ?? "expense"]} ${active && active !== c.category ? "opacity-45" : ""}`}
              style={{ width: `max(2px, calc((100% - 7rem) * ${c.width / 100}))` }}
            />
            <span className="amount text-[15px]">{c.amount}</span>
          </span>
          {active === c.category && (
            <Tip className="right-0 bottom-full">
              <strong>{c.share}%</strong> of the total, {c.count} {c.count === 1 ? "entry" : "entries"}
            </Tip>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MonthColumns({ months, kind }: { months: MonthBar[]; kind: "expense" | "income" }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <figure>
      <ol className="grid h-36 grid-cols-6 items-end border-b border-ink-soft/40">
        {months.map((m, i) => (
          <li
            key={m.fullMonth}
            tabIndex={0}
            aria-label={`${m.fullMonth}: ${m.amount}`}
            className="relative flex h-full items-end justify-center rounded-t"
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          >
            <span
              className={`w-6 rounded-t transition-[height] duration-500 ${FLOW[kind]} ${(active ?? 5) === i ? "" : "opacity-45"}`}
              style={{ height: m.height > 0 ? `max(2px, ${m.height * 0.85}%)` : 0 }}
            />
            {active === i && (
              <Tip className={`bottom-full ${i < 2 ? "left-0" : i > 3 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
                <strong>{m.amount}</strong> in {m.fullMonth}
              </Tip>
            )}
          </li>
        ))}
      </ol>
      <div aria-hidden className="mt-1 grid grid-cols-6 text-center text-[15px] text-ink-soft">
        {months.map((m, i) => (
          <span key={m.fullMonth} className={i === 5 ? "font-semibold text-ink" : ""}>
            {m.month}
          </span>
        ))}
      </div>
    </figure>
  );
}

const MIX = { fd: "bg-leaf", equity: "bg-amber", mutual_fund: "bg-cloth", bond: "bg-blue" };

export function MixBar({ mix }: { mix: { type: PortfolioView["mix"][number]["type"]; label: string; share: string; amount: string | null }[] }) {
  return (
    <div>
      <div className="flex h-6 gap-0.5" aria-hidden>
        {mix.map((m) => (
          <span
            key={m.type}
            className={`min-w-1 first:rounded-l last:rounded-r ${MIX[m.type]}`}
            style={{ flexGrow: Number(m.share), flexBasis: 0 }}
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
        {mix.map((m) => (
          <li key={m.type} className="flex items-baseline gap-2 border-b border-rule py-1.5 text-[15px]">
            <span className={`size-3 shrink-0 self-center rounded-sm ${MIX[m.type]}`} aria-hidden />
            {m.label}
            {m.amount && <span className="text-ink-soft">{m.share}%</span>}
            <span className="amount ml-auto">{m.amount ?? `${m.share}%`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tip({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span role="tooltip" className={`pointer-events-none absolute z-10 rounded bg-ink px-2.5 py-1 text-[15px] whitespace-nowrap text-white ${className}`}>
      {children}
    </span>
  );
}
