import type { TaxView } from "@/lib/cards";

/** Both regimes side by side. `full` adds the assumptions and sources in the open. */
export function TaxSheet({ tax, full = false }: { tax: TaxView; full?: boolean }) {
  const unverified = tax.sources.filter((s) => !s.verified);
  const background = (
    <>
      {tax.assumptions.length > 0 && (
        <div>
          <h4 className="font-semibold">What this assumes</h4>
          <ul className="mt-1 list-disc pl-5">
            {tax.assumptions.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </div>
      )}
      {tax.missing.length > 0 && (
        <div>
          <h4 className="font-semibold">Tell me these for a better answer</h4>
          <ul className="mt-1 list-disc pl-5">
            {tax.missing.map((m) => <li key={m}>{m}</li>)}
          </ul>
        </div>
      )}
      <div>
        <h4 className="font-semibold">Sources</h4>
        <ul className="mt-1">
          {tax.sources.map((s) => (
            <li key={s.title}>
              <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-rule underline-offset-2 hover:decoration-ink">
                {s.title}, {/^\d/.test(s.section) ? `section ${s.section}` : s.section}
              </a>
              {!s.verified && <span className="ml-1 bg-turmeric/35 px-1">not yet verified</span>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );

  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={`Income tax, tax year ${tax.taxYear}`}>
      <div className="grid grid-cols-2">
        {(["new", "old"] as const).map((regime) => (
          <div key={regime} className={`p-4 ${regime === "old" ? "amount-rule" : ""}`}>
            <h3 className="font-semibold">{regime === "new" ? "New regime" : "Old regime"}</h3>
            <p className={`amount mt-1 text-2xl sm:text-3xl ${tax.better === regime ? "text-leaf" : ""}`}>{tax[regime].total}</p>
            <p className="min-h-6 text-[15px] text-leaf">{tax.better === regime && `Costs ${tax.difference} less`}</p>
            <dl className="mt-3 text-[15px]">
              {tax[regime].lines.map((line) => (
                <div key={line.label} className="flex flex-wrap justify-between gap-x-2 border-t border-rule py-1.5">
                  <dt className="text-ink-soft">{line.label}</dt>
                  <dd className="amount ml-auto">{line.amount}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 border-t border-rule px-4 py-3 text-[15px]">
        {tax.whatIf && <p>{tax.whatIf}</p>}
        {tax.notes.map((n) => <p key={n}>{n}</p>)}
        {unverified.length > 0 && (
          <p className="bg-turmeric/35 px-2 py-1">
            Not yet checked against this year&rsquo;s Finance Act: {unverified.map((s) => s.title.toLowerCase()).join(", ")}.
          </p>
        )}
        {full ? background : (
          <details>
            <summary className="cursor-pointer text-ink-soft hover:text-ink">Assumptions, missing details and sources</summary>
            <div className="mt-2 flex flex-col gap-3">{background}</div>
          </details>
        )}
        <p className="text-ink-soft">This is information, not professional tax advice.</p>
      </div>
    </section>
  );
}
