import type { DebtView, GoalView, PlanView } from "@/lib/cards";

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="mt-2 h-1.5 rounded bg-rule" role="img" aria-label={label}>
      <div className="h-full rounded bg-leaf" style={{ width: `${value}%` }} />
    </div>
  );
}

export function GoalRow({ goal, children }: { goal: GoalView; children?: React.ReactNode }) {
  return (
    <li className="flex items-stretch">
      <div className="min-w-0 flex-1 px-4 py-3">
        <p className="font-medium break-words">{goal.name}</p>
        <Progress value={goal.progress} label={`${goal.progress}% saved`} />
        <p className="mt-1 text-[15px] text-ink-soft">
          {goal.reached ? `Reached. ${goal.saved} saved.` : `${goal.saved} of ${goal.target}, by ${goal.due}`}
        </p>
        {goal.late && <p className="text-[15px] font-medium text-cloth">The date has passed. Choose a new one.</p>}
        {children}
      </div>
      <div className="amount-rule flex w-[9.5rem] shrink-0 flex-col items-end px-3 py-3">
        {goal.reached ? (
          <span className="amount text-lg text-leaf">Done</span>
        ) : (
          <>
            <span className="amount text-lg">{goal.monthly}</span>
            <span className="text-[15px] text-ink-soft">a month</span>
          </>
        )}
      </div>
    </li>
  );
}

export function DebtRow({ debt, children }: { debt: DebtView; children?: React.ReactNode }) {
  return (
    <li className="flex items-stretch">
      <div className="min-w-0 flex-1 px-4 py-3">
        <p className="font-medium break-words">{debt.name}</p>
        <p className="text-[15px] text-ink-soft">
          {debt.cleared ? "Fully paid" : `${debt.rate} a year, ${debt.monthly} a month${debt.clearBy ? `. Ends ${debt.clearBy}` : ""}`}
        </p>
        {!debt.cleared && <p className="text-[15px] text-ink-soft">Interest this month: {debt.interestNow}</p>}
        {children}
      </div>
      <div className="amount-rule flex w-[9.5rem] shrink-0 flex-col items-end px-3 py-3">
        <span className={`amount text-lg ${debt.cleared ? "text-leaf" : ""}`}>{debt.cleared ? "Cleared" : debt.balance}</span>
        {!debt.cleared && <span className="text-[15px] text-ink-soft">still owed</span>}
      </div>
    </li>
  );
}

/** When the loans end and what the plan saves. */
export function PayoffLine({ plan }: { plan: PlanView }) {
  if (plan.problem) return <p className="font-medium text-cloth">{plan.problem}</p>;
  if (!plan.payoff) return null;
  const { by, months, interest, saves, sooner } = plan.payoff;
  return (
    <p>
      Free of loans by <strong>{by}</strong>, in {months}, with {interest} more in interest.
      {saves && <span className="text-leaf"> That saves {saves}{sooner && ` and ${sooner}`} against paying only the usual amounts.</span>}
    </p>
  );
}

export function BudgetLine({ plan }: { plan: PlanView }) {
  if (!plan.budget) return <p>Record a full month of income and spending to see whether this fits.</p>;
  const { spare, months, short } = plan.budget;
  const basis = `Over the last ${months === 1 ? "full month" : `${months} full months`} you had about ${spare} a month left after spending`;
  return short ? (
    <p>{basis}, so this is <strong className="text-cloth">{short} short</strong>. Give a goal more time, or save a smaller amount.</p>
  ) : (
    <p>{basis}, so <strong className="text-leaf">this fits</strong>.</p>
  );
}

export function PlanCard({ plan }: { plan: PlanView }) {
  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label="Your plan">
      <header className="flex items-baseline justify-between gap-4 border-b border-rule px-4 py-3">
        <h3 className="font-semibold">To put aside each month</h3>
        <span className="amount text-3xl">{plan.needed}</span>
      </header>
      <ul className="divide-y divide-rule">
        {plan.goals.map((g) => <GoalRow key={g.id} goal={g} />)}
        {plan.debts.map((d) => <DebtRow key={d.id} debt={d} />)}
      </ul>
      <div className="flex flex-col gap-2 border-t border-rule px-4 py-3 text-[15px]">
        <PayoffLine plan={plan} />
        <BudgetLine plan={plan} />
      </div>
    </section>
  );
}
