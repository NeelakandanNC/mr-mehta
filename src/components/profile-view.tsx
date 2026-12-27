import type { ProfileView } from "@/lib/cards";
import { MixBar } from "./charts";

/** What anyone with the link sees. */
export function ProfileSheet({ profile }: { profile: ProfileView }) {
  const { growth, loss, value, invested, mix, achievements } = profile;
  return (
    <div className="flex flex-col gap-9">
      {growth ? (
        <header>
          <p className="text-lg text-ink-soft">{value ? "Investments worth today" : loss ? "Investments are down" : "Investments have grown"}</p>
          <p className={`amount text-6xl leading-none sm:text-7xl ${value ? "" : loss ? "text-cloth" : "text-leaf"}`}>{value ?? growth}</p>
          {value && (
            <p className="mt-2">
              <span className={`amount ${loss ? "text-cloth" : "text-leaf"}`}>{growth}</span> on {invested} invested
            </p>
          )}
        </header>
      ) : (
        <p>No investments yet.</p>
      )}
      {mix.length > 0 && <MixBar mix={mix} />}
      {achievements.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Achievements</h2>
          <ul className="divide-y divide-rule rounded-md border border-rule bg-sheet">
            {achievements.map((a) => (
              <li key={a.title} className="px-4 py-3">
                <p className="text-lg font-semibold">{a.title}</p>
                <p className="text-[15px] text-ink-soft">{a.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
