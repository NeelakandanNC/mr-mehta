"use client";

import { useState } from "react";
import type { ChartMark, ChartView, Tone } from "@/lib/cards";

const TONE: Record<Tone, string> = { expense: "bg-cloth", income: "bg-leaf", before: "bg-ink-soft/45" };

/** Drawn from whatever chart the question called for. */
export function InstantChart({ chart }: { chart: ChartView }) {
  const Plot = chart.form === "columns" ? Columns : Rows;
  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={`${chart.title}, ${chart.periodLabel}`}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-rule px-4 py-3">
        <div>
          <h3 className="font-semibold">{chart.title}</h3>
          <p className="text-[15px] text-ink-soft">{chart.periodLabel.charAt(0).toUpperCase() + chart.periodLabel.slice(1)}</p>
        </div>
        <p className="sm:text-right">
          <span className="block text-[15px] text-ink-soft">{chart.headline.label}</span>
          <span className="amount text-3xl">{chart.headline.amount}</span>
        </p>
      </header>
      <div className="px-4 py-3">
        {chart.legend.length > 0 && (
          <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
            {chart.legend.map((l) => (
              <li key={l.tone} className="flex items-center gap-2">
                <span aria-hidden className={`size-3 rounded-sm ${TONE[l.tone]}`} />
                {l.label}
              </li>
            ))}
          </ul>
        )}
        <div className={chart.panels.length > 1 ? "grid gap-x-8 gap-y-5 sm:grid-cols-2" : ""}>
          {chart.panels.map((p) => (
            <Plot key={p.label ?? "all"} panel={p} short={chart.panels.length > 1} />
          ))}
        </div>
      </div>
      {chart.facts.length > 0 && (
        <dl className="border-t border-rule px-4 py-1">
          {chart.facts.map((f) => (
            <div key={f.label} className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-rule py-1.5 text-[15px] last:border-0">
              <dt className="text-ink-soft">{f.label}</dt>
              <dd className="font-semibold">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {chart.notes.map((n) => (
        <p key={n} className="border-t border-rule px-4 py-2 text-[15px] text-ink-soft">{n}</p>
      ))}
    </section>
  );
}

type Panel = ChartView["panels"][number];

function Columns({ panel, short }: { panel: Panel; short: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const n = panel.points.length;
  // Labels thin out before they collide.
  const every = Math.ceil(n / (short ? 6 : 8));
  const shown = active === null ? null : panel.points[active];
  const grid = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };
  return (
    <figure>
      <figcaption className="flex min-h-7 items-baseline justify-between gap-3 text-[15px]">
        {/* The value being pointed at takes the caption's place, so nothing is ever covered. */}
        {shown ? (
          <>
            <span className="text-ink-soft">{shown.full}{shown.partial ? ", not complete" : ""}</span>
            <span className="flex gap-3">
              {shown.marks.map((m) => <Value key={m.tone} mark={m} dot={shown.marks.length > 1} />)}
            </span>
          </>
        ) : (
          <>
            <span className="font-semibold">{panel.label}</span>
            {panel.average && <span className="text-ink-soft">Line at the average, <span className="amount text-ink">{panel.average.amount}</span></span>}
          </>
        )}
      </figcaption>
      <div className={`relative mt-2 ${short ? "h-24" : "h-40"} border-b border-ink-soft/40`}>
        <ol className="grid h-full items-end" style={grid} onPointerLeave={() => setActive(null)}>
          {panel.points.map((p, i) => (
            <li
              key={p.full}
              tabIndex={0}
              aria-label={`${p.full}: ${p.marks.map((m) => (p.marks.length > 1 ? `${m.tone === "income" ? "came in" : "went out"} ${m.amount}` : m.amount)).join(", ")}${p.partial ? ", not complete" : ""}`}
              className="flex h-full items-end justify-center gap-0.5"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              {p.marks.map((m) => (
                <span
                  key={m.tone}
                  className={`${p.marks.length > 1 ? "w-[36%]" : "w-3/5"} max-w-7 rounded-t transition-[height,opacity] duration-500 ${TONE[m.tone]} ${active !== null && active !== i ? "opacity-40" : p.partial ? "opacity-55" : ""}`}
                  style={{ height: m.size > 0 ? `max(2px, ${m.size}%)` : 0 }}
                />
              ))}
            </li>
          ))}
        </ol>
        {panel.average && (
          <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ink" style={{ bottom: `${panel.average.size}%` }} />
        )}
      </div>
      <div aria-hidden className="mt-1 grid text-[15px] text-ink-soft" style={grid}>
        {panel.points.map((p, i) => (
          <span key={p.full} className={`flex justify-center whitespace-nowrap ${i === active ? "font-semibold text-ink" : ""}`}>
            {(n - 1 - i) % every === 0 ? p.label : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

function Rows({ panel }: { panel: Panel; short: boolean }) {
  return (
    <ul>
      {panel.points.map((p) => (
        <li key={p.full} className="border-b border-rule py-2 last:border-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-[15px]">
            <span className="min-w-0 font-medium break-words">{p.label}</span>
            {p.note && <span className="text-ink-soft">{p.note}</span>}
          </div>
          {p.marks.map((m) => (
            <span key={m.tone} className="mt-1 flex items-center gap-2 border-l border-ink-soft/40">
              {/* 7rem is kept free for the amount at the tip of the longest bar. */}
              <span className={`h-3.5 shrink-0 rounded-r ${TONE[m.tone]}`} style={{ width: m.size > 0 ? `max(2px, calc((100% - 7rem) * ${m.size / 100}))` : 0 }} />
              <span className={`amount text-[15px] ${m.tone === "before" ? "font-medium text-ink-soft" : ""}`}>{m.amount}</span>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

function Value({ mark, dot }: { mark: ChartMark; dot: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      {dot && <span aria-hidden className={`size-3 rounded-sm ${TONE[mark.tone]}`} />}
      <span className="amount">{mark.amount}</span>
    </span>
  );
}
