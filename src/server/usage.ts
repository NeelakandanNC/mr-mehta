import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { dailyUsage } from "@/db/schema";
import { todayIST } from "@/lib/date";

/** Per person and for everyone together, each day. Sarvam credits are shared by all visitors. */
const LIMITS = {
  chat: { each: 80, all: 1500 },
  voice: { each: 100, all: 1500 },
  speak: { each: 60, all: 1000 },
  file: { each: 10, all: 150 },
  pitch: { each: 15, all: 300 },
  // The voice agent is billed by the minute.
  call: { each: 3, all: 30 },
  connect: { each: 30, all: 600 },
  app: { each: 150, all: 3000 },
} as const;

/** Counts one use. Returns a message to show when a limit is reached, else null. */
export async function overLimit(userId: string, kind: keyof typeof LIMITS): Promise<string | null> {
  const day = todayIST();
  const rows = await getDb()
    .insert(dailyUsage)
    // Always in the same order, so two requests cannot block each other.
    .values([
      { day, kind, who: "everyone" },
      { day, kind, who: userId },
    ])
    .onConflictDoUpdate({
      target: [dailyUsage.day, dailyUsage.who, dailyUsage.kind],
      set: { used: sql`${dailyUsage.used} + 1` },
    })
    .returning({ who: dailyUsage.who, used: dailyUsage.used });
  const used = (who: string) => rows.find((r) => r.who === who)?.used ?? 0;
  if (used(userId) > LIMITS[kind].each) return "You have reached today's limit for this. Try again tomorrow.";
  if (used("everyone") > LIMITS[kind].all) return "Mr. Mehta has had a busy day and is out of credits. Try again tomorrow.";
  return null;
}
