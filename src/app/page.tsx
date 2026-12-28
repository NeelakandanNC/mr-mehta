import { Book, type PageName } from "@/components/book";
import { Landing } from "@/components/landing";
import { todayIST } from "@/lib/date";
import { getUser } from "@/server/auth";
import { currentThread, loadMessages, refreshCards } from "@/server/chat";
import { getOverview } from "@/server/overview";

const PAGES = ["expense", "income", "invested", "plan", "family", "tax", "apps"];

export default async function Home({ searchParams }: PageProps<"/">) {
  const user = await getUser();
  if (!user) return <Landing />;
  const { page, app_error } = await searchParams;
  const [overview, messages] = await Promise.all([
    getOverview(user.id),
    currentThread(user.id)
      .then((thread) => loadMessages(user.id, thread, 40))
      .then((all) => refreshCards(user.id, all)),
  ]);
  return (
    <Book
      overview={overview}
      messages={messages}
      today={todayIST()}
      isGuest={user.isGuest}
      appFailed={app_error !== undefined}
      startOn={typeof page === "string" && PAGES.includes(page) ? (page as PageName) : null}
    />
  );
}
