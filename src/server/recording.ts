import "server-only";
import { getUser, unauthorized } from "./auth";
import { failed, problem } from "./respond";
import { overLimit } from "./usage";

/** 30 seconds of browser audio is well under this. */
const MAX_BYTES = 3 * 1024 * 1024;

/** Handles one voice clip. The audio is passed straight to Sarvam and never stored. */
export async function withRecording(request: Request, read: (audio: Blob) => Promise<object>): Promise<Response> {
  const user = await getUser();
  if (!user) return unauthorized();
  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("audio/")) return problem("Send an audio recording.", 415);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    return problem("That recording is empty or too long.", 413);
  }
  const limit = await overLimit(user.id, "voice");
  if (limit) return problem(limit, 429);
  try {
    return Response.json(await read(new Blob([bytes], { type })));
  } catch (error) {
    return failed(error);
  }
}
