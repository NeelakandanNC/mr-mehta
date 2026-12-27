"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { DebtView, GoalView } from "@/lib/cards";
import { Headline, Section, type Props } from "./pages";
import { BudgetLine, DebtRow, GoalRow, PayoffLine } from "./plan-card";

type Act = (body: Record<string, unknown>) => Promise<boolean>;
const digits = (amount: string) => amount.replace(/[₹,%]/g, "");
const small = "underline underline-offset-2 hover:text-cloth";

function Form({ act, action, saved, onDone, children }: { act: Act; action: string; saved: string; onDone: () => void; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid grid-cols-2 gap-3 px-4 py-4 text-[15px]"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const done = await act({ action, ...Object.fromEntries(new FormData(event.currentTarget)) });
        setBusy(false);
        if (done) onDone();
      }}
    >
      {children}
      <div className="col-span-2 flex gap-2">
        <button className="button button-cloth" disabled={busy}>{saved}</button>
        <button type="button" className="button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label>{label}<input className="field mt-1" required maxLength={60} {...input} /></label>;
}

function GoalForm({ goal, act, onDone }: { goal?: GoalView; act: Act; onDone: () => void }) {
  return (
    <Form act={act} action="goal" saved={goal ? "Save changes" : "Add goal"} onDone={onDone}>
      {/* The name decides which goal is changed, so it stays as it is. */}
      <Field label="Saving for" name="name" defaultValue={goal?.name} readOnly={!!goal} placeholder="New bike" />
      <Field label="By" name="due" type="date" defaultValue={goal?.dueOn} />
      <Field label="Cost" name="target" defaultValue={goal && digits(goal.target)} placeholder="1.2 lakh" />
      <Field label="Saved so far" name="saved" defaultValue={goal ? digits(goal.saved) : ""} placeholder="0" required={false} />
    </Form>
  );
}

function DebtForm({ debt, act, onDone }: { debt?: DebtView; act: Act; onDone: () => void }) {
  return (
    <Form act={act} action="debt" saved={debt ? "Save changes" : "Add loan"} onDone={onDone}>
      <Field label="Loan or card" name="name" defaultValue={debt?.name} readOnly={!!debt} placeholder="Car loan" />
      <Field label="Still owed" name="balance" defaultValue={debt && digits(debt.balance)} placeholder="2.5 lakh" />
      <Field label="Interest a year, %" name="rate" defaultValue={debt && digits(debt.rate)} placeholder="10.5" inputMode="decimal" />
      <Field label="Paid each month" name="monthly" defaultValue={debt && digits(debt.monthly)} placeholder="8000" />
    </Form>
  );
}

const ORDER = [
  ["highest_rate", "Highest interest first", "Costs the least overall."],
  ["smallest_balance", "Smallest loan first", "Finishes one loan sooner."],
] as const;

export function PlanPage({ data, refresh }: Props) {
  const { plan } = data;
  /** What is being added or edited: "goal", "debt" or an id. */
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act: Act = async (body) => {
    setError(null);
    try {
      await api("/api/plan", "POST", body);
      await refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const close = () => setOpen(null);
  const actions = (kind: "goal" | "debt", item: { id: string; name: string }) => (
    <p className="mt-1 flex gap-4 text-[15px] text-ink-soft">
      <button className={small} onClick={() => setOpen(item.id)}>Update</button>
      <button className={small} onClick={() => confirm(`Remove ${item.name} from your plan?`) && void act({ action: "remove", kind, id: item.id })}>Remove</button>
    </p>
  );
  const owes = plan.debts.some((d) => !d.cleared);
  const list = "divide-y divide-rule rounded-md border border-rule bg-sheet";

  return (
    <>
      <Headline title="To put aside each month" amount={plan.needed}>
        {plan.goals.length + plan.debts.length > 0 ? (
          <BudgetLine plan={plan} />
        ) : (
          <>Try saying <span className="font-semibold">&ldquo;I want to save 1 lakh for a bike in 10 months&rdquo;</span></>
        )}
      </Headline>
      {error && <p role="alert" className="font-medium text-cloth">{error}</p>}

      <Section title="Saving for">
        {(plan.goals.length > 0 || open === "goal") && (
          <ul className={list}>
            {plan.goals.map((g) =>
              open === g.id ? <li key={g.id}><GoalForm goal={g} act={act} onDone={close} /></li> : <GoalRow key={g.id} goal={g}>{actions("goal", g)}</GoalRow>,
            )}
            {open === "goal" && <li><GoalForm act={act} onDone={close} /></li>}
          </ul>
        )}
        {open !== "goal" && <button className="button mt-3" onClick={() => setOpen("goal")}>Add a goal</button>}
        {plan.goals.length > 0 && <p className="mt-2 text-[15px] text-ink-soft">Monthly amounts don&rsquo;t count any interest your savings may earn.</p>}
      </Section>

      <Section title={owes ? `Loans, ${plan.owed} in all` : "Loans"}>
        {(plan.debts.length > 0 || open === "debt") && (
          <ul className={list}>
            {plan.debts.map((d) =>
              open === d.id ? <li key={d.id}><DebtForm debt={d} act={act} onDone={close} /></li> : <DebtRow key={d.id} debt={d}>{actions("debt", d)}</DebtRow>,
            )}
            {open === "debt" && <li><DebtForm act={act} onDone={close} /></li>}
          </ul>
        )}
        {open !== "debt" && <button className="button mt-3" onClick={() => setOpen("debt")}>Add a loan or card balance</button>}
      </Section>

      {owes && (
        <Section title="Getting out of debt">
          <PayoffLine plan={plan} />
          <form
            key={plan.extra}
            className="mt-4 flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void act({ action: "payoff", extra: new FormData(event.currentTarget).get("extra") });
            }}
          >
            <label className="text-[15px]">
              Extra I can pay each month
              <input name="extra" className="field amount mt-1" defaultValue={digits(plan.extra)} maxLength={30} />
            </label>
            <button className="button button-cloth shrink-0 whitespace-nowrap">Work it out</button>
          </form>
          {plan.debts.filter((d) => !d.cleared).length > 1 && (
            <fieldset className="mt-4">
              <legend className="text-[15px]">Where the extra goes first</legend>
              {ORDER.map(([value, title, about]) => (
                <label key={value} className="mt-2 flex cursor-pointer gap-3">
                  <input type="radio" name="order" className="mt-1 size-4 accent-cloth" checked={plan.order === value} onChange={() => void act({ action: "payoff", order: value })} />
                  <span>{title}<span className="block text-[15px] text-ink-soft">{about}</span></span>
                </label>
              ))}
            </fieldset>
          )}
          <p className="mt-4 text-[15px] text-ink-soft">An estimate from the rates you gave, with no new borrowing. Ask your lender about charges for paying early.</p>
        </Section>
      )}
    </>
  );
}
