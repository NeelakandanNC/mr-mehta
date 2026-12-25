"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { CalendarView, EntryView } from "@/lib/cards";
import { EntryRows } from "./entry-rows";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** One hue, lighter to darker. Ink stays readable until the last step. */
const SHADE = [
  "bg-sheet",
  "bg-cloth/15",
  "bg-cloth/30",
  "bg-cloth/50",
  "bg-cloth text-white",
];

/** The month as a wall calendar: darker squares are the days more went out. */
export function MonthCalendar({ calendar }: { calendar: CalendarView }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState<{ date: string; entries: EntryView[]; error?: string } | null>(null);
  const after = (7 - ((calendar.offset + calendar.days.length) % 7)) % 7;
  const day = calendar.days.find((d) => d.date === picked);

  // Asks again when the calendar changes, so an entry added by voice shows up here too.
  useEffect(() => {
    if (!picked) return;
    let current = true;
    api<{ entries: EntryView[] }>(`/api/transactions?on=${picked}`).then(
      ({ entries }) => current && setShown({ date: picked, entries }),
      (e: Error) => current && setShown({ date: picked, entries: [], error: e.message }),
    );
    return () => {
      current = false;
    };
  }, [picked, calendar]);

  return (
    <>
      <div className="overflow-hidden rounded-md border border-rule bg-rule">
        <div aria-hidden className="grid grid-cols-7 bg-paper text-center text-[15px] text-ink-soft">
          {DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
        </div>
        <ol className="grid grid-cols-7 gap-px pt-px">
          {calendar.offset > 0 && <li aria-hidden className="bg-paper" style={{ gridColumn: `span ${calendar.offset}` }} />}
          {calendar.days.map((d) => (
            <li key={d.date} className="bg-sheet">
              <button
                disabled={d.when === "future"}
                aria-pressed={picked === d.date}
                aria-label={`${d.day} ${calendar.month}: ${d.when === "future" ? "not yet" : d.amount ? `${d.amount} spent` : "nothing spent"}`}
                aria-current={d.when === "today" ? "date" : undefined}
                className={`relative flex h-14 w-full flex-col justify-between px-1.5 py-1 text-left leading-none -outline-offset-2 focus-visible:-outline-offset-3 sm:h-16 sm:px-2 sm:py-1.5 ${SHADE[d.level]} ${
                  picked === d.date ? "outline-3 outline-ink" : "enabled:hover:outline-2 enabled:hover:outline-ink-soft"
                }`}
                onClick={() => setPicked(picked === d.date ? null : d.date)}
              >
                <span className={`text-[15px] ${d.when === "future" ? "text-ink-soft/70" : ""} ${d.when === "today" ? "font-bold underline decoration-2 underline-offset-3" : ""}`}>
                  {d.day}
                </span>
                {d.short && <span className="amount self-end text-xs [font-stretch:100%] sm:text-[15px]">{d.short}</span>}
              </button>
            </li>
          ))}
          {after > 0 && <li aria-hidden className="bg-paper" style={{ gridColumn: `span ${after}` }} />}
        </ol>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[15px] text-ink-soft">
        Less spent
        <span aria-hidden className="flex gap-0.5">
          {SHADE.slice(1).map((shade) => <span key={shade} className={`size-4 rounded-sm ${shade}`} />)}
        </span>
        More spent
        {!picked && <span className="sm:ml-auto">Tap a day to see its entries.</span>}
      </p>
      {day && (
        <div className="mt-4" aria-live="polite">
          <h4 className="mb-2 flex items-baseline justify-between gap-4 font-semibold">
            {day.day} {calendar.month}
            <span className="amount text-xl">{day.amount ?? "₹0"}</span>
          </h4>
          {!day.amount ? (
            <p className="text-ink-soft">Nothing was spent on this day.</p>
          ) : shown?.date !== day.date ? (
            <p className="text-ink-soft">Opening the day…</p>
          ) : shown.error ? (
            <p role="alert" className="font-medium text-cloth">{shown.error}</p>
          ) : (
            <EntryRows entries={shown.entries} />
          )}
        </div>
      )}
    </>
  );
}
