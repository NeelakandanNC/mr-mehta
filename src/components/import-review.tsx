"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { ROW_TYPES, type Card, type ReviewRow, type ReviewView, type RowType } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, label } from "@/lib/categories";

export function PasswordForm({ onSubmit }: { onSubmit: (password: string) => void }) {
  return (
    <form
      className="flex max-w-sm flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(new FormData(event.currentTarget).get("password")!.toString());
      }}
    >
      <label className="min-w-0 flex-1">
        PDF password
        <input name="password" type="password" className="field" autoComplete="off" required autoFocus />
      </label>
      <button className="button button-cloth">Open it</button>
      <p className="w-full text-[15px] text-ink-soft">Used once to open this file, then forgotten.</p>
    </form>
  );
}

/** Everything found in a file, for the user to check. Nothing is saved until they say so. */
export function ImportReview({
  review,
  today,
  onSaved,
  onDismiss,
}: {
  review: ReviewView;
  today: string;
  onSaved: (reply: { id: string; cards: Card[] }) => void;
  onDismiss: () => void;
}) {
  const [rows, setRows] = useState(review.rows);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = rows.filter((r) => r.include).length;
  const change = (index: number, patch: Partial<ReviewRow>) =>
    setRows((all) => all.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api("/api/imports/save", "POST", { issuer: review.issuer, rows }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-md border border-rule bg-sheet" aria-label="Check before saving">
      <header className="border-b border-rule px-4 py-3">
        <h3 className="font-semibold">Check these before saving</h3>
        <p className="text-[15px] text-ink-soft">
          {review.rows.length} {review.rows.length === 1 ? "line" : "lines"} from {review.issuer || "your file"}, {review.moneyOut} out and{" "}
          {review.moneyIn} in.
        </p>
        {review.balances === true && (
          <p className="text-[15px] font-medium text-leaf">These add up to the statement&apos;s closing balance.</p>
        )}
        {review.balances === false && (
          <p className="text-[15px] font-medium text-cloth">
            These don&apos;t add up to the closing balance, so a line may be missing or misread.
          </p>
        )}
        {review.unread > 0 && (
          <p className="text-[15px] font-medium text-cloth">
            {review.unread} more {review.unread === 1 ? "line" : "lines"} had no readable amount.
          </p>
        )}
      </header>
      <ul className="max-h-[42vh] divide-y divide-rule overflow-y-auto">
        {rows.map((row, index) => (
          <Row key={index} row={row} today={today} onChange={(patch) => change(index, patch)} />
        ))}
      </ul>
      {error && (
        <p role="alert" className="border-t border-rule px-4 py-2 font-medium text-cloth">
          {error}
        </p>
      )}
      <footer className="flex flex-wrap gap-2 border-t border-rule px-4 py-3">
        <button className="button button-cloth" onClick={save} disabled={busy || chosen === 0}>
          {busy ? "Saving…" : `Save ${chosen}`}
        </button>
        <button className="button" onClick={onDismiss} disabled={busy}>
          Save none
        </button>
      </footer>
    </section>
  );
}

function Row({ row, today, onChange }: { row: ReviewRow; today: string; onChange: (patch: Partial<ReviewRow>) => void }) {
  const small = "rounded border border-rule bg-white px-1.5 py-1 text-[15px]";
  const categories = row.type === "expense" ? EXPENSE_CATEGORIES : row.type === "income" ? INCOME_CATEGORIES : null;
  return (
    <li className="flex items-stretch">
      <label className="flex items-start px-4 pt-4">
        <span className="sr-only">Save {row.name}</span>
        <input type="checkbox" className="size-5 accent-cloth" checked={row.include} onChange={(e) => onChange({ include: e.target.checked })} />
      </label>
      <div className={`min-w-0 flex-1 py-3 pr-3 ${row.include ? "" : "opacity-65"}`}>
        <input
          aria-label="Name"
          className="w-full rounded bg-transparent font-medium hover:bg-white focus:bg-white"
          value={row.name}
          maxLength={120}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <select
            aria-label={`Type of ${row.name}`}
            className={small}
            value={row.type}
            onChange={(e) => {
              const type = e.target.value as RowType;
              onChange({ type, category: type === "expense" || type === "income" ? "other" : null, note: null, sure: 100 });
            }}
          >
            {Object.entries(ROW_TYPES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          {categories && (
            <select aria-label={`Category of ${row.name}`} className={small} value={row.category ?? "other"} onChange={(e) => onChange({ category: e.target.value })}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          )}
          <input aria-label="Date" type="date" className={small} max={today} value={row.date} onChange={(e) => onChange({ date: e.target.value })} />
          {(row.type === "fd" || row.type === "bond") && (
            <label className="flex items-center gap-1 text-[15px]">
              Rate
              <input className={`${small} w-16`} inputMode="decimal" placeholder="%" value={row.rate} onChange={(e) => onChange({ rate: e.target.value })} />
            </label>
          )}
          {(row.type === "fd" || row.type === "bond") && (
            <label className="flex items-center gap-1 text-[15px]">
              Matures
              <input type="date" className={small} value={row.maturesOn} onChange={(e) => onChange({ maturesOn: e.target.value })} />
            </label>
          )}
          {(row.type === "equity" || row.type === "bond" || row.type === "mutual_fund") && (
            <label className="flex items-center gap-1 text-[15px]">
              {row.type === "equity" ? "Shares" : "Units"}
              <input className={`${small} w-20`} inputMode="decimal" value={row.units} onChange={(e) => onChange({ units: e.target.value })} />
            </label>
          )}
        </div>
        {row.note && (
          <p className="mt-1.5 text-[15px]">
            <span className="bg-turmeric/35 px-1">{row.note}</span>
          </p>
        )}
      </div>
      <p className={`amount-rule amount flex w-28 shrink-0 items-start sm:w-32 justify-end px-3 pt-3 text-lg ${row.incoming ? "text-leaf" : ""}`}>
        {row.incoming ? "+" : ""}₹{row.amount.replace(/\.00$/, "")}
      </p>
    </li>
  );
}
