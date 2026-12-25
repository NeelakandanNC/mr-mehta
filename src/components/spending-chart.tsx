import type { SpendingView } from "@/lib/cards";
import { CategoryBars } from "./charts";

export function SpendingChart({ spending }: { spending: SpendingView }) {
  const word = spending.kind === "income" ? "Received" : "Spent";
  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={`${word}, ${spending.periodLabel}`}>
      <header className="flex items-baseline justify-between gap-4 border-b border-rule px-4 py-3">
        <h3 className="font-semibold">
          {word}, {spending.periodLabel.toLowerCase()}
        </h3>
        <span className="amount text-3xl">{spending.total}</span>
      </header>
      <div className="px-4 py-3">
        <CategoryBars data={spending} />
      </div>
    </section>
  );
}
