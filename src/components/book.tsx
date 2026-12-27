"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { Card, Overview } from "@/lib/cards";
import { createClient } from "@/lib/supabase/browser";
import { Chat, type Message } from "./chat";
import { ExpensePage, FamilyPage, IncomePage, InvestedPage, TaxPage } from "./pages";
import { PlanPage } from "./plan-page";

const PAGES = {
  expense: { label: "Expense", view: ExpensePage, figure: (o: Overview) => o.expense.month.total },
  income: { label: "Income", view: IncomePage, figure: (o: Overview) => o.income.month.total },
  invested: { label: "Invested", view: InvestedPage, figure: (o: Overview) => o.portfolio.value },
  plan: { label: "Plan", view: PlanPage, figure: (o: Overview) => (o.plan.goals.length + o.plan.debts.length ? o.plan.needed : "Start") },
  family: { label: "Family", view: FamilyPage, figure: (o: Overview) => o.family?.invested ?? "Create" },
  tax: {
    label: "Tax",
    view: TaxPage,
    figure: (o: Overview) => (o.tax ? (o.tax.better === "old" ? o.tax.old.total : o.tax.new.total) : "Ask"),
  },
};
export type PageName = keyof typeof PAGES;
const NAMES = Object.keys(PAGES) as PageName[];

/** On a phone the pages run past the edge, so the open one is brought into view. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest", inline: "center" });

/** The page a chat card belongs to, so the book turns to it. */
function pageFor(card: Card): PageName | null {
  switch (card.type) {
    case "entries": {
      const kind = card.entries[0]?.kind;
      return kind === "expense" || kind === "income" ? kind : null;
    }
    case "spending":
      return card.spending.kind;
    case "holdings":
    case "portfolio":
      return "invested";
    case "tax":
    case "family":
    case "plan":
      return card.type;
    case "pitch":
      return null;
  }
}

/** An open ledger: the conversation on the left page, the accounts on the right. */
export function Book({
  overview: initial,
  messages,
  today,
  isGuest,
  startOn,
}: {
  overview: Overview;
  messages: Message[];
  today: string;
  isGuest: boolean;
  startOn: PageName | null;
}) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const [page, setPage] = useState<PageName>(startOn ?? "expense");
  /** Phones show one page at a time. */
  const [chatOpen, setChatOpen] = useState(startOn === null);
  const latest = useRef(0);
  const sheet = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const next = await api<Overview>("/api/overview").catch(() => null);
    if (next && turn === latest.current) setOverview(next);
  }, []);

  const open = useCallback((name: PageName) => {
    setPage(name);
    sheet.current?.scrollTo({ top: 0 });
  }, []);

  const onCard = useCallback(
    (card: Card) => {
      const name = pageFor(card);
      if (name) open(name);
      void refresh();
    },
    [open, refresh],
  );

  async function signOut() {
    if (isGuest && !confirm("Guest entries can't be recovered after you sign out. Sign out?")) return;
    await createClient().auth.signOut();
    router.replace("/");
    router.refresh();
  }

  async function deleteAll() {
    if (!confirm("Delete your account and everything saved in it? This can't be undone.")) return;
    try {
      await api("/api/account", "DELETE");
      await createClient().auth.signOut({ scope: "local" });
      router.replace("/");
      router.refresh();
    } catch (error) {
      alert((error as Error).message);
    }
  }

  const Page = PAGES[page].view;
  const tab = "shrink-0 rounded-t-md px-3 pt-2 pb-2.5 text-left lg:min-w-0 lg:flex-1 lg:px-2 xl:px-3";
  const chosen = "bg-paper text-ink";
  const other = "text-white/90 hover:bg-cloth-deep hover:text-white";

  return (
    <div className="flex h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1.1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      <header className="flex items-center justify-between bg-cloth px-5 pt-3 pb-1 text-white lg:py-3">
        <span className="text-2xl font-bold [font-stretch:120%] lg:text-3xl">{APP_NAME}</span>
        <button onClick={signOut} className="rounded px-2 py-1 text-[15px] text-white/90 hover:text-white hover:underline">
          Sign out
        </button>
      </header>
      <nav aria-label="Your book" className="flex items-end gap-1 overflow-x-auto bg-cloth px-3 pt-2 lg:col-span-2 lg:pr-4 lg:pl-7">
        <button className={`${tab} lg:hidden ${chatOpen ? "bg-sheet text-ink" : other}`} aria-current={chatOpen ? "page" : undefined} onClick={() => setChatOpen(true)}>
          Chat
        </button>
        {NAMES.map((name) => {
          const current = page === name;
          return (
            <button
              key={name}
              ref={current && !chatOpen ? intoView : undefined}
              aria-current={current ? "page" : undefined}
              className={`${tab} ${current ? (chatOpen ? `${other} lg:bg-paper lg:text-ink lg:hover:bg-paper lg:hover:text-ink` : chosen) : other}`}
              onClick={() => {
                setChatOpen(false);
                open(name);
              }}
            >
              {PAGES[name].label}
              <span className="amount hidden truncate text-sm lg:block xl:text-lg">
                {PAGES[name].figure(overview).replace(/\.\d+$/, "")}
              </span>
            </button>
          );
        })}
      </nav>

      <div className={`min-h-0 flex-1 bg-sheet ${chatOpen ? "flex" : "hidden lg:flex"}`}>
        <Chat initialMessages={messages} today={today} onCard={onCard} onChanged={refresh} />
      </div>
      <div aria-hidden className="spine hidden lg:block" />
      <div ref={sheet} className={`min-h-0 flex-1 overflow-y-auto ${chatOpen ? "hidden lg:block" : ""}`}>
        <div className="mx-auto flex max-w-2xl flex-col gap-9 px-5 py-8 lg:px-8">
          <Page data={overview} refresh={refresh} />
          <button onClick={deleteAll} className="self-start text-[15px] text-ink-soft underline underline-offset-2 hover:text-cloth">
            Delete my account and data
          </button>
        </div>
      </div>
    </div>
  );
}
