import { getUser, unauthorized } from "@/server/auth";
import { SarvamError } from "@/server/sarvam/client";
import { transcribe } from "@/server/sarvam/transcribe";

export const maxDuration = 60;

/** 30 seconds of browser audio is well under this. */
const MAX_BYTES = 3 * 1024 * 1024;

/** The audio is passed straight to Sarvam and never stored. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return unauthorized();
  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("audio/")) {
    return Response.json({ error: "Send an audio recording." }, { status: 415 });
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    return Response.json({ error: "That recording is empty or too long." }, { status: 413 });
  }
  try {
    return Response.json(await transcribe(new Blob([bytes], { type })));
  } catch (error) {
    if (error instanceof SarvamError) {
      return Response.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }
}
