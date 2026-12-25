import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Card } from "@/lib/cards";
import type { ChatEvent } from "@/lib/chat-events";
import { todayIST } from "@/lib/date";
import { runAgent } from "@/server/agent/loop";
import { systemPrompt } from "@/server/agent/prompt";
import { getUser, unauthorized } from "@/server/auth";
import { currentThread, loadMessages, messagesInLastDay, saveMessage } from "@/server/chat";
import { complete, type ChatMessage } from "@/server/sarvam/chat";
import { SarvamError } from "@/server/sarvam/client";

export const maxDuration = 60;

const HISTORY = 16;
const DAILY_LIMIT = 200;

const Body = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(4000),
  via: z.enum(["voice", "text"]),
  language: z.string().max(10).nullish(),
});

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "That message could not be read." }, { status: 400 });
  }
  const { id, text, via, language } = body.data;

  if ((await messagesInLastDay(user.id)) >= DAILY_LIMIT) {
    return Response.json(
      { error: "You have reached today's message limit. Try again tomorrow." },
      { status: 429 },
    );
  }
  const threadId = await currentThread(user.id);
  const history = await loadMessages(user.id, threadId, HISTORY);
  const isNew = await saveMessage({ id, threadId, userId: user.id, role: "user", text, cards: [] });
  if (!isNew) return Response.json({ error: "That message was already sent." }, { status: 409 });

  const today = todayIST();
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(today, { text, language }) },
    ...history.filter((m) => m.text).map((m) => ({ role: m.role, content: m.text })),
    { role: "user", content: text },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      // If the browser leaves, finish anyway so the saved chat matches the data.
      const send = (event: ChatEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false;
        }
      };
      const cards: Card[] = [];
      let reply = "";
      try {
        reply = await runAgent({
          complete,
          messages,
          sessionId: threadId,
          context: {
            userId: user.id,
            batchId: randomUUID(),
            entryMethod: via,
            today,
            saved: new Set(),
            onCard: (card) => {
              cards.push(card);
              send({ type: "card", card });
            },
          },
          onText: (delta) => send({ type: "text", delta }),
          onTextReset: () => send({ type: "text_reset" }),
        });
        if (!reply && cards.length === 0) {
          send({ type: "error", message: "No answer came back. Try asking again." });
        }
      } catch (error) {
        if (!(error instanceof SarvamError)) {
          console.error("chat failed", error instanceof Error ? error.name : "unknown");
        }
        send({
          type: "error",
          message: error instanceof SarvamError ? error.message : "Something went wrong on our side. Try again.",
        });
      }
      const replyId = randomUUID();
      if (reply || cards.length) {
        await saveMessage({
          id: replyId,
          threadId,
          userId: user.id,
          role: "assistant",
          text: reply,
          cards,
        }).catch(() => console.error("could not save the reply"));
      }
      send({ type: "done", id: replyId, text: reply });
      if (open) controller.close();
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" },
  });
}
