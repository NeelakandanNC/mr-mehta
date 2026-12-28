import { getUser, unauthorized } from "@/server/auth";
import { failed, problem } from "@/server/respond";
import { overLimit } from "@/server/usage";
import { callAddress } from "@/server/voice-agent";

/**
 * The voice agent's browser kit asks here instead of Sarvam, so the key never leaves the server.
 * It puts an agent's name in the path. That is ignored: only our own agent can be reached.
 */
export async function GET() {
  const user = await getUser();
  if (!user) return unauthorized();
  try {
    const limit = await overLimit(user.id, "call");
    if (limit) return problem(limit, 429);
    return Response.json(await callAddress(), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failed(error);
  }
}
