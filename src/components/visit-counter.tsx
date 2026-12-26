"use client";

import { Analytics } from "@vercel/analytics/next";
import { publicUrl } from "@/lib/page-url";

/** Counts page visits with Vercel Web Analytics. It never sees chats, amounts or files. */
export function VisitCounter() {
  return <Analytics beforeSend={(event) => ({ ...event, url: publicUrl(event.url) })} />;
}
