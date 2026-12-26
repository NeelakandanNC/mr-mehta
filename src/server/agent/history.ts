import "server-only";
import type { Card } from "@/lib/cards";
import type { StoredMessage } from "@/server/chat";
import type { ChatMessage } from "@/server/sarvam/chat";

/** What a reply said when its only content was a card. */
function cardText(cards: Card[]): string {
  const pitch = cards.find((c) => c.type === "pitch")?.pitch;
  if (!pitch) return "Done. The card shows it.";
  if (pitch.alarm) return pitch.alarm;
  return [pitch.title, ...pitch.signs.flatMap((s) => [s.finding, s.question]), pitch.footer].join("\n");
}

/**
 * Earlier turns, as the model should see them. A message that looks unanswered gets answered
 * again, and its money recorded again, so every message kept here comes with its reply.
 */
export function pastTurns(history: Pick<StoredMessage, "role" | "text" | "cards">[]): ChatMessage[] {
  return history.flatMap((m, i): ChatMessage[] => {
    if (m.role === "assistant") return [{ role: "assistant", content: m.text || cardText(m.cards) }];
    return history[i + 1]?.role === "assistant" ? [{ role: "user", content: m.text }] : [];
  });
}
