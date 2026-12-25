import type { EntryView } from "@/lib/cards";
import { label } from "@/lib/categories";

/** Entries as ruled ledger lines, for reading only. */
export function EntryRows({ entries }: { entries: EntryView[] }) {
  return (
    <ul className="divide-y divide-rule rounded-md border border-rule bg-sheet">
      {entries.map((e) => {
        const category = label(e.category ?? "other");
        const heading = e.note ?? e.merchant ?? category;
        return (
          <li key={e.id} className="flex items-stretch">
            <div className="min-w-0 flex-1 px-4 py-2.5">
              <p className="break-words first-letter:uppercase">{heading}</p>
              <p className="text-[15px] text-ink-soft">
                {[heading !== category && category, e.sources[0] && label(e.sources[0].method), e.dateLabel].filter(Boolean).join(", ")}
              </p>
            </div>
            <span className="amount-rule amount flex w-32 shrink-0 items-center justify-end px-4">{e.amount}</span>
          </li>
        );
      })}
    </ul>
  );
}
