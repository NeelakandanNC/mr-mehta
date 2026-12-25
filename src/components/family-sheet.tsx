import type { FamilyView } from "@/lib/cards";

/** Income against spending for each member, on one scale. */
export function FamilySheet({ family }: { family: FamilyView }) {
  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={family.name}>
      <p className="flex gap-5 border-b border-rule px-4 py-2 text-[15px]">
        <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-leaf" aria-hidden /> Earned this month</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-cloth" aria-hidden /> Spent this month</span>
      </p>
      <ul className="divide-y divide-rule">
        {family.members.map((m) => (
          <li key={m.name} className="flex items-stretch">
            <div className="min-w-0 flex-1 px-4 py-3">
              <p className="font-medium">
                {m.name}
                {m.isYou && m.name.toLowerCase() !== "you" && <span className="font-normal text-ink-soft"> (you)</span>}
              </p>
              {([["bg-leaf", m.income, m.incomeWidth, "Earned"], ["bg-cloth", m.spent, m.spentWidth, "Spent"]] as const).map(
                ([color, amount, width, label]) => (
                  <p key={label} className="mt-1 flex items-center gap-2">
                    <span className="sr-only">{label}</span>
                    <span className={`h-3.5 shrink-0 rounded-r ${color}`} style={{ width: `max(2px, calc((100% - 6.5rem) * ${width / 100}))` }} />
                    <span className="amount text-[15px]">{amount}</span>
                  </p>
                ),
              )}
              {m.details ? (
                <details className="mt-2 text-[15px] text-ink-soft">
                  <summary className="cursor-pointer hover:text-ink">Details</summary>
                  <div className="mt-1 grid gap-4 sm:grid-cols-2">
                    {([["Spent on", m.details.spending], ["Invested in", m.details.mix]] as const).map(([title, lines]) => (
                      <div key={title}>
                        <p className="font-medium text-ink">{title}</p>
                        {lines.length === 0 && <p>Nothing yet</p>}
                        {lines.map((l) => (
                          <p key={l.label} className="flex justify-between gap-2">
                            {l.label} <span className="amount">{l.amount}</span>
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </details>
              ) : (
                <p className="mt-2 text-[15px] text-ink-soft">Shares totals only</p>
              )}
            </div>
            <div className="amount-rule flex w-[9.5rem] shrink-0 flex-col items-end px-3 py-3">
              <span className="text-[15px] text-ink-soft">Invested</span>
              <span className="amount text-lg">{m.invested}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
