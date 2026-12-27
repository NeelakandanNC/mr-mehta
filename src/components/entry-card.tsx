"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { Card, EntryView } from "@/lib/cards";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, label, METHODS } from "@/lib/categories";

const TITLES = { added: "Saved", changed: "Changed", undone: "Removed", found: "Entries" };

export function EntryCard({
  card,
  today,
  onChange,
}: {
  card: Extract<Card, { type: "entries" }>;
  today: string;
  onChange: (entries: EntryView[]) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = card.entries.filter((e) => !e.undone);
  const title = live.length === 0 ? TITLES.undone : TITLES[card.title];

  async function undo() {
    setBusy(true);
    setError(null);
    try {
      const undone = await Promise.all(
        live.map((e) => api<{ entries: EntryView[] }>("/api/transactions/undo", "POST", { id: e.id })),
      );
      onChange(undone.flatMap((r) => r.entries));
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (card.entries.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-md border border-rule bg-sheet" aria-label={title}>
      <header className="flex items-center justify-between border-b border-rule px-4 py-2">
        <h3 className="font-semibold">{title}</h3>
        {live.length > 0 && (
          <button className="button py-1" onClick={undo} disabled={busy}>
            {live.length > 1 ? `Undo all ${live.length}` : "Undo"}
          </button>
        )}
      </header>
      <ul className="divide-y divide-rule">
        {card.entries.map((entry) => (
          <li key={entry.id}>
            {editing === entry.id ? (
              <EditForm
                entry={entry}
                today={today}
                onCancel={() => setEditing(null)}
                onSaved={(e) => {
                  onChange([e]);
                  setEditing(null);
                }}
              />
            ) : (
              <EntryRow entry={entry} onEdit={() => setEditing(entry.id)} />
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="border-t border-rule px-4 py-2 font-medium text-cloth">
          {error}
        </p>
      )}
    </section>
  );
}

function sourceText(entry: EntryView): string {
  const names = entry.sources.map((s) =>
    s.account && s.account.toLowerCase() !== label(s.method).toLowerCase()
      ? `${label(s.method)} (${s.account})`
      : label(s.method),
  );
  if (entry.kind === "transfer") return names.join(" to ");
  if (names.length > 1) return entry.sources.map((s, i) => `${s.amount} ${names[i]}`).join(" + ");
  return names[0] ?? "";
}

function EntryRow({ entry, onEdit }: { entry: EntryView; onEdit: () => void }) {
  const fallback = entry.kind === "transfer" ? "Transfer" : label(entry.category ?? "other");
  const heading = entry.note ?? entry.merchant ?? fallback;
  const details = [
    entry.note && entry.merchant,
    heading !== fallback && fallback,
    sourceText(entry),
    [entry.dateLabel, entry.time].filter(Boolean).join(" "),
  ].filter(Boolean);

  return (
    <div className={`flex items-stretch ${entry.undone ? "text-ink-soft line-through" : ""}`}>
      <div className="min-w-0 flex-1 px-4 py-3">
        <p className="font-medium break-words first-letter:uppercase">{heading}</p>
        <p className="text-[15px] text-ink-soft">{details.join(", ")}</p>
        {!entry.undone && entry.assumptions.length > 0 && (
          <p className="mt-1 text-[15px]">
            <span className="bg-turmeric/35 px-1">Assumed: {entry.assumptions.join(". ")}.</span>
          </p>
        )}
      </div>
      <div className="amount-rule flex min-w-32 flex-col items-end px-4 py-3">
        <span className={`amount text-xl ${entry.kind === "income" && !entry.undone ? "text-leaf" : ""}`}>
          {entry.kind === "income" ? "+" : ""}
          {entry.amount}
        </span>
        {!entry.undone && (
          <button
            onClick={onEdit}
            className="mt-auto pt-1 text-[15px] text-ink-soft underline underline-offset-2 hover:text-ink"
            aria-label={`Edit ${heading}, ${entry.amount}`}
          >
            Edit
          </button>
        )}
      </div>
    </div>
  );
}

function EditForm({
  entry,
  today,
  onCancel,
  onSaved,
}: {
  entry: EntryView;
  today: string;
  onCancel: () => void;
  onSaved: (entry: EntryView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState(entry.kind);
  const method = entry.sources[0]?.method ?? "unspecified";
  const isSplit = entry.kind !== "transfer" && entry.sources.length > 1;
  const plainAmount = entry.amount.replace(/[₹,]/g, "");

  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => form.get(name)?.toString().trim();
    const patch: Record<string, unknown> = {};
    if (kind !== entry.kind) patch.kind = kind;
    if (value("amount") !== undefined && value("amount") !== plainAmount) patch.amount = value("amount");
    if (value("date") !== entry.occurredOn) patch.date = value("date");
    if (value("note") !== (entry.note ?? "")) patch.note = value("note") || null;
    if (value("merchant") !== (entry.merchant ?? "")) patch.merchant = value("merchant") || null;
    if (value("category") && value("category") !== entry.category) patch.category = value("category");
    if (value("method") && value("method") !== method) patch.source = { method: value("method") };
    if (Object.keys(patch).length === 0) return onCancel();

    setBusy(true);
    setError(null);
    try {
      onSaved((await api<{ entry: EntryView }>(`/api/transactions/${entry.id}`, "PATCH", patch)).entry);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid grid-cols-2 gap-3 px-4 py-4 text-[15px]">
      {entry.kind !== "transfer" && (
        <fieldset className="col-span-2 flex gap-5">
          <legend className="sr-only">Money in or out</legend>
          {([["expense", "Money out"], ["income", "Money in"]] as const).map(([value, text]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="kind" className="size-4 accent-cloth" checked={kind === value} onChange={() => setKind(value)} />
              {text}
            </label>
          ))}
        </fieldset>
      )}
      <label>
        Amount
        <input name="amount" className="field amount" defaultValue={plainAmount} disabled={isSplit} required autoFocus />
      </label>
      <label>
        Date
        <input name="date" type="date" className="field" defaultValue={entry.occurredOn} max={today} required />
      </label>
      <label>
        What for
        <input name="note" className="field" defaultValue={entry.note ?? ""} maxLength={280} />
      </label>
      <label>
        {kind === "income" ? "From" : "Paid to"}
        <input name="merchant" className="field" defaultValue={entry.merchant ?? ""} maxLength={120} />
      </label>
      {entry.kind !== "transfer" && (
        <>
          <label>
            Category
            <select key={kind} name="category" className="field" defaultValue={kind === entry.kind ? (entry.category ?? "other") : "other"}>
              {(kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kind === "income" ? "Received by" : "Paid by"}
            <select name="method" className="field" defaultValue={method} disabled={isSplit}>
              {method === "unspecified" && (
                <option value="unspecified" disabled>
                  Choose one
                </option>
              )}
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {label(m)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="col-span-2 font-medium text-cloth">
          {error}
        </p>
      )}
      <div className="col-span-2 flex gap-2">
        <button className="button button-cloth" disabled={busy}>
          Save changes
        </button>
        <button type="button" className="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
