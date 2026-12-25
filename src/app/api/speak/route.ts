import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { chatMessages } from "@/db/schema";
import { speechLanguage } from "@/lib/speech";
import { getUser, unauthorized } from "@/server/auth";
import { SarvamError } from "@/server/sarvam/client";
import { speak } from "@/server/sarvam/speak";

export const maxDuration = 60;

const Query = z.object({ id: z.uuid(), spoken: z.string().max(10).optional() });

/** Reads one of the user's own saved replies aloud. It never accepts free text. */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const query = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return Response.json({ error: "Which message?" }, { status: 400 });
  const [message] = await getDb()
    .select({ text: chatMessages.text })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.id, query.data.id),
        eq(chatMessages.userId, user.id),
        eq(chatMessages.role, "assistant"),
      ),
    );
  if (!message?.text) return Response.json({ error: "That reply was not found." }, { status: 404 });
  const language = speechLanguage(message.text, query.data.spoken);
  if (!language) return Response.json({ error: "There is no voice for this language yet." }, { status: 422 });
  try {
    return new Response(await speak(message.text, language), {
      headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
    });
  } catch (error) {
    if (error instanceof SarvamError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
