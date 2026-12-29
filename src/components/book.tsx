"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import type { Card, Overview } from "@/lib/cards";
import { createClient } from "@/lib/supabase/browser";
import { AppsPage } from "./apps-page";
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
  apps: { label: "Apps", view: AppsPage, figure: (o: Overview) => String(o.apps.filter((a) => a.status === "on").length || "Connect") },
};
export type PageName = keyof typeof PAGES;
const NAMES = Object.keys(PAGES) as PageName[];
/** The bar at the bottom of a phone holds these. The rest are under More. */
const IN_BAR: PageName[] = ["expense", "income", "invested"];
const IN_MORE = NAMES.filter((name) => !IN_BAR.includes(name));
const ABOUT: Partial<Record<PageName, string>> = {
  plan: "Goals and loans",
  family: "Everyone's totals",
  tax: "Both regimes, compared",
  apps: "Your broker and other apps",
};

/** The page a chat card belongs to, so the book turns to it. */
function pageFor(card: Card): PageName | null {
  switch (card.type) {
    case "entries": {
      const kind = card.entries[0]?.kind;
      return kind === "expense" || kind === "income" ? kind : null;
    }
    case "spending":
      return card.spending.kind;
    case "chart":
      return card.chart.kind;
    case "holdings":
    case "portfolio":
      return "invested";
    case "tax":
    case "family":
    case "plan":
      return card.type;
    case "pitch":
    case "call":
    case "approval":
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
  appFailed,
}: {
  overview: Overview;
  messages: Message[];
  today: string;
  isGuest: boolean;
  startOn: PageName | null;
  /** Someone just came back from an app's sign-in page and it did not work. */
  appFailed: boolean;
}) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const [page, setPage] = useState<PageName>(startOn ?? "expense");
  /** Phones show one page at a time. */
  const [shown, setShown] = useState<"chat" | "page" | "more">(startOn === null ? "chat" : "page");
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
  const turnTo = (name: PageName) => {
    setShown("page");
    open(name);
  };
  const endings = (
    <>
      <button onClick={signOut} className="text-[15px] text-ink-soft underline underline-offset-2 hover:text-cloth lg:hidden">
        Sign out
      </button>
      <button onClick={deleteAll} className="text-[15px] text-ink-soft underline underline-offset-2 hover:text-cloth">
        Delete my account and data
      </button>
    </>
  );

  return (
    <div className="flex h-dvh flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1.1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      <header className="stitch-bottom flex items-center justify-between bg-cloth px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-3.5 text-white lg:bg-none lg:px-5 lg:py-3">
        <span className="text-xl font-bold [font-stretch:120%] lg:text-3xl">{APP_NAME}</span>
        <button onClick={signOut} className="hidden rounded px-2 py-1 text-[15px] text-white/90 hover:text-white hover:underline lg:block">
          Sign out
        </button>
      </header>
      <nav aria-label="Your book" className="hidden items-end gap-1 bg-cloth pt-2 pr-4 pl-7 lg:col-span-2 lg:flex">
        {NAMES.map((name) => (
          <button
            key={name}
            aria-current={page === name ? "page" : undefined}
            className={`min-w-0 flex-1 rounded-t-md px-2 pt-2 pb-2.5 text-left xl:px-3 ${page === name ? "bg-paper text-ink" : "text-white/90 hover:bg-cloth-deep hover:text-white"}`}
            onClick={() => turnTo(name)}
          >
            {PAGES[name].label}
            <span className="amount hidden truncate text-sm 2xl:block">{PAGES[name].figure(overview).replace(/\.\d+$/, "")}</span>
          </button>
        ))}
      </nav>

      <div className={`min-h-0 flex-1 bg-sheet ${shown === "chat" ? "flex" : "hidden lg:flex"}`}>
        <Chat initialMessages={messages} today={today} onCard={onCard} onChanged={refresh} />
      </div>
      <div aria-hidden className="spine hidden lg:block" />
      <div ref={sheet} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${shown === "page" ? "" : "hidden lg:block"}`}>
        <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-6 lg:gap-9 lg:px-8 lg:py-8">
          <Page data={overview} refresh={refresh} {...(page === "apps" && appFailed && { problem: "The app was not connected. Start again below." })} />
          <div className="flex flex-wrap gap-x-6 gap-y-2">{endings}</div>
        </div>
      </div>

      {shown === "more" && (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:hidden">
          <ul className="divide-y divide-rule rounded-md border border-rule bg-sheet">
            {IN_MORE.map((name) => (
              <li key={name}>
                <button className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left" onClick={() => turnTo(name)}>
                  <span>
                    <span className="block text-lg font-semibold">{PAGES[name].label}</span>
                    <span className="text-[15px] text-ink-soft">{ABOUT[name]}</span>
                  </span>
                  <span className="amount text-lg">{PAGES[name].figure(overview).replace(/\.\d+$/, "")}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">{endings}</div>
        </div>
      )}

      <nav aria-label="Pages" className="grid grid-cols-5 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden">
        <BarButton icon="chat" current={shown === "chat"} onClick={() => setShown("chat")}>Chat</BarButton>
        {IN_BAR.map((name) => (
          <BarButton key={name} icon={name as Icon} current={shown === "page" && page === name} onClick={() => turnTo(name)}>
            {PAGES[name].label}
          </BarButton>
        ))}
        <BarButton icon="more" current={shown === "more" || (shown === "page" && IN_MORE.includes(page))} onClick={() => setShown("more")}>More</BarButton>
      </nav>
    </div>
  );
}

const ICONS = {
  chat: "M4 5h16v11H10l-5 4v-4H4z",
  expense: "M12 5v13M6.5 12.5 12 18l5.5-5.5",
  income: "M12 19V6M6.5 11.5 12 6l5.5 5.5",
  invested: "M4 19h16M7 19v-5M12 19V9M17 19V5",
  more: "M5 7h14M5 12h14M5 17h14",
};
type Icon = keyof typeof ICONS;

function BarButton({ icon, current, onClick, children }: { icon: Icon; current: boolean; onClick: () => void; children: string }) {
  return (
    <button
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-3 text-sm ${current ? "border-cloth font-semibold text-cloth" : "border-transparent text-ink-soft"}`}
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={ICONS[icon]} />
      </svg>
      {children}
    </button>
  );
}
