"use client";

import { useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { EntryView, FlowView, MonthBar, Overview, SpendingView } from "@/lib/cards";
import { CategoryBars, MixBar, MonthColumns } from "./charts";
import { EntryRows } from "./entry-rows";
import { FamilySheet } from "./family-sheet";
import { HoldingList } from "./holding-list";
import { MonthCalendar } from "./month-calendar";
import { ProfileSharing } from "./profile-sharing";
import { ShareChoice } from "./share-choice";
import { TaxSheet } from "./tax-sheet";

export type Props = { data: Overview; refresh: () => Promise<void> };

export function Headline({ title, amount, children }: { title: string; amount: string; children?: React.ReactNode }) {
  return (
    <header>
      <h2 className="text-lg text-ink-soft">{title}</h2>
      <p className="amount text-5xl leading-none sm:text-6xl">{amount.replace(/\.\d+$/, "")}</p>
      {children && <div className="mt-2">{children}</div>}
    </header>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const Say = ({ children }: { children: string }) => (
  <p className="rounded-md border border-dashed border-ink-soft/50 px-4 py-6 text-center">
    Nothing here yet. Try saying <span className="font-semibold">&ldquo;{children}&rdquo;</span>
  </p>
);

function FlowPage({
  kind,
  month,
  months,
  recent,
  children,
  calendar,
  empty,
  by,
}: {
  kind: "expense" | "income";
  month: SpendingView;
  months: MonthBar[];
  recent: EntryView[];
  children?: React.ReactNode;
  calendar?: React.ReactNode;
  empty: string;
  by: string;
}) {
  return (
    <>
      <Headline title={kind === "expense" ? "Spent this month" : "Received this month"} amount={month.total}>
        {children}
      </Headline>
      {calendar}
      <Section title={by}>
        {month.count > 0 ? <CategoryBars data={month} /> : <Say>{empty}</Say>}
      </Section>
      <Section title="Last six months">
        <MonthColumns months={months} kind={kind} />
      </Section>
      {recent.length > 0 && (
        <Section title="Latest entries">
          <EntryRows entries={recent} />
        </Section>
      )}
    </>
  );
}

/** This month's income as one bar: what has gone, and what is still there. */
function Unspent({ flow }: { flow: FlowView }) {
  return (
    <div className="mt-5">
      <div className="flex h-7 gap-0.5" aria-hidden>
        <span className="min-w-1 rounded-l bg-cloth last:rounded-r" style={{ width: `${flow.spentWidth}%` }} />
        {!flow.over && <span className="min-w-0 flex-1 rounded-r bg-leaf" />}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <span>
          <strong className="amount text-xl">{flow.gap}</strong> {flow.over ? "more than you received" : "not spent yet"}
        </span>
        <span className="text-ink-soft">{flow.received} received this month</span>
      </p>
    </div>
  );
}

export function ExpensePage({ data }: Props) {
  const { month, months, change, recent, calendar, flow } = data.expense;
  return (
    <FlowPage
      kind="expense"
      month={month}
      months={months}
      recent={recent}
      by="Where it went this month"
      empty="Paid 450 for lunch on UPI"
      calendar={
        <Section title={calendar.month}>
          <MonthCalendar calendar={calendar} />
        </Section>
      }
    >
      {change}
      {flow && <Unspent flow={flow} />}
    </FlowPage>
  );
}

export function IncomePage({ data }: Props) {
  const { month, months, year, recent } = data.income;
  return (
    <FlowPage kind="income" month={month} months={months} recent={recent} by="Where it came from this month" empty="Salary of 85,000 came today">
      {year.count > 0 && `${year.total} so far this tax year`}
    </FlowPage>
  );
}

export function InvestedPage({ data, refresh }: Props) {
  const { portfolio } = data;
  if (portfolio.holdings.length === 0) {
    return (
      <>
        <Headline title="Your investments" amount="₹0" />
        <Say>1 lakh FD in HDFC at 7% for one year</Say>
      </>
    );
  }
  return (
    <>
      <Headline title="Worth today" amount={portfolio.value}>
        <span className={portfolio.loss ? "text-cloth" : "text-leaf"}>
          <span className="amount">{portfolio.gain}</span> ({portfolio.gainPercent})
        </span>{" "}
        on {portfolio.invested} invested
        {portfolio.someAtCost && <p className="text-[15px] text-ink-soft">Items without a current price are counted at what you paid.</p>}
      </Headline>
      <Section title="What it is made of">
        <MixBar mix={portfolio.mix} />
        {portfolio.notes.map((n) => <p key={n} className="mt-3">{n}</p>)}
      </Section>
      <Section title="What you hold">
        <div className="rounded-md border border-rule bg-sheet">
          <HoldingList holdings={portfolio.holdings} onRemoved={() => void refresh()} />
        </div>
      </Section>
      <Section title="Show it off">
        <ProfileSharing profile={data.profile} refresh={refresh} />
      </Section>
    </>
  );
}

export function TaxPage({ data }: Props) {
  if (!data.tax) {
    return (
      <>
        <Headline title="Income tax, 2026-27" amount="₹0" />
        {data.taxProblem ? <p>{data.taxProblem}</p> : <Say>My salary is 15 lakh a year. How much tax will I pay?</Say>}
      </>
    );
  }
  const { tax } = data;
  return (
    <>
      <Headline title={`Your income tax, tax year ${tax.taxYear}`} amount={tax.better === "old" ? tax.old.total : tax.new.total}>
        {tax.better === "same" ? "Both regimes cost the same" : `In the ${tax.better} regime, which costs ${tax.difference} less`}
      </Headline>
      <Section title="Income counted">
        <dl className="border-t border-rule text-[15px]">
          {tax.income.map((l) => (
            <div key={l.label} className="flex justify-between border-b border-rule py-1.5">
              <dt>{l.label}</dt>
              <dd className="amount">{l.amount}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <TaxSheet tax={tax} full />
    </>
  );
}

export function FamilyPage({ data, refresh }: Props) {
  const { family } = data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ token?: string }>("/api/family", "POST", body);
      if (result.token) {
        setCopied(false);
        setLink(`${location.origin}/join/${result.token}`);
      } else if (body.action === "cancel_invite") setLink(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  const problem = error && <p role="alert" className="font-medium text-cloth">{error}</p>;

  if (!family) {
    return (
      <>
        <header>
          <h2 className="text-3xl leading-tight font-bold">See your family&rsquo;s money together</h2>
          <p className="mt-2 text-ink-soft">
            Create a family and send a link. Each person chooses what to share, and nobody can change anyone else&rsquo;s entries.
          </p>
        </header>
        <form
          className="flex max-w-sm flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void act({ action: "create", name: form.get("family"), displayName: form.get("name") });
          }}
        >
          <label>Family name<input name="family" className="field mt-1" maxLength={40} required /></label>
          <label>Your name<input name="name" className="field mt-1" maxLength={40} required /></label>
          <button className="button button-cloth py-2.5" disabled={busy}>Create family</button>
          {problem}
        </form>
      </>
    );
  }
  return (
    <>
      <Headline title={`${family.name}, invested together`} amount={family.invested}>
        Earned {family.income} and spent {family.spent} this month
      </Headline>
      <Section title="By member">
        <FamilySheet family={family} />
        <p className="mt-2 text-[15px] text-ink-soft">Tax is always worked out for each person separately.</p>
      </Section>
      <Section title="Invite someone">
        {link ? (
          <div className="flex flex-wrap gap-2">
            <input readOnly value={link} aria-label="Invite link" className="field min-w-48 flex-1" onFocus={(e) => e.target.select()} />
            <button
              className="button button-cloth shrink-0"
              onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setError("Select the link and copy it."))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              className="button shrink-0"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(`Join “${family.name}” on ${APP_NAME}, so we can see our money together: ${link}`)}`}
            >
              Send on WhatsApp
            </a>
          </div>
        ) : (
          <button className="button button-cloth" disabled={busy} onClick={() => act({ action: "invite" })}>Create invite link</button>
        )}
        <p className="mt-2 text-[15px] text-ink-soft">Works for one person, for 7 days.</p>
        {family.invites.length > 0 && (
          <ul className="mt-3 border-t border-rule text-[15px]">
            {family.invites.map((i) => (
              <li key={i.id} className="flex justify-between gap-4 border-b border-rule py-1.5">
                <span>Unused link, works until {i.expires}</span>
                <button className="underline underline-offset-2 hover:text-cloth" disabled={busy} onClick={() => act({ action: "cancel_invite", id: i.id })}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <ShareChoice value={family.yourShare} disabled={busy} onChange={(share) => act({ action: "share", share })} />
      {problem}
      <button
        className="self-start text-[15px] text-ink-soft underline underline-offset-2 hover:text-cloth"
        disabled={busy}
        onClick={() => {
          if (confirm("Leave this family? You will need a new invite to come back.")) {
            setLink(null);
            void act({ action: "leave" });
          }
        }}
      >
        Leave family
      </button>
    </>
  );
}
