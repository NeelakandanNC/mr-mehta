import type { Card } from "./cards";

/** One JSON object per line, from /api/chat to the browser. */
export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "text_reset" }
  | { type: "card"; card: Card }
  | { type: "error"; message: string }
  | { type: "done"; id: string; text: string };
