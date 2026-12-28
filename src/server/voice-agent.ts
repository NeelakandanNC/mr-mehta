import "server-only";
import { createHash } from "node:crypto";
import { SarvamError } from "./sarvam/client";

/** The calling agent built in Sarvam Voice Agents. These are names, not secrets. */
const AGENT = {
  org: "01a14465-b645-720d-b9a4-09518e99a931",
  workspace: "01a14465-b64c-7f1a-a032-cdc6fe53cfbf",
  app: "Conversatio-4f9b6a89-854f",
};

export const callsReady = () => Boolean(process.env.SARVAM_VOICE_AGENTS_KEY);

/** What Sarvam knows this person as. It says nothing about them, and marks which calls are theirs. */
export const callerId = (userId: string) =>
  "web-" + createHash("sha256").update(`mr-mehta-caller:${userId}`).digest("hex").slice(0, 32);

export type SaidLine = { role: "agent" | "user"; text: string };

type Interaction = {
  interaction_id?: string;
  user_identifier?: string;
  original_transcript?: { role?: string; text?: string }[] | null;
};

/** Picks out one call, and only if this person made it. */
export function findCall(items: Interaction[], userId: string, interactionId: string): SaidLine[] | null {
  const call = items.find((i) => i.interaction_id === interactionId && i.user_identifier === callerId(userId));
  if (!call?.original_transcript) return null;
  return call.original_transcript.flatMap((l): SaidLine[] =>
    l.text?.trim() ? [{ role: l.role === "agent" ? "agent" : "user", text: l.text.trim() }] : [],
  );
}

/** What was said on a finished call. Sarvam needs a few seconds to write it up; null until then. */
export async function callTranscript(userId: string, interactionId: string): Promise<SaidLine[] | null> {
  const query = new URLSearchParams({
    include_transcript: "true",
    sort_by: "start_datetime",
    sort_order: "desc",
    start_datetime: new Date(Date.now() - 30 * 60_000).toISOString(),
    end_datetime: new Date(Date.now() + 60_000).toISOString(),
    limit: "50",
    offset: "0",
  });
  const response = await fetch(`https://apps.sarvam.ai/api/analytics/v1/${AGENT.org}/${AGENT.workspace}/${AGENT.app}/interactions?${query}`, {
    headers: { "X-API-Key": process.env.SARVAM_VOICE_AGENTS_KEY ?? "" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) {
    console.error(`voice agent transcript failed with ${response?.status ?? "no answer"}`);
    throw new SarvamError("The notes could not be read right now. Try again in a moment.", 502);
  }
  const body = (await response.json()) as { items?: Interaction[] };
  return findCall(body.items ?? [], userId, interactionId);
}

/** A one-time address the browser uses to join a call. The key itself stays here. */
export async function callAddress(): Promise<{ url: string; reference_id: string }> {
  const key = process.env.SARVAM_VOICE_AGENTS_KEY;
  if (!key) throw new SarvamError("Calls are not set up on this site yet.", 503);
  const path = `orgs/${AGENT.org}/workspaces/${AGENT.workspace}/apps/${AGENT.app}/url?interaction_type=call`;
  const response = await fetch(`https://apps.sarvam.ai/api/app-runtime/${path}`, {
    headers: { "X-API-Key": key },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (typeof body?.url !== "string" || !/^wss:\/\/([\w-]+\.)*sarvam\.ai(\/|:|\?)/.test(body.url)) {
    console.error(`voice agent address failed with ${response?.status ?? "no answer"}`);
    throw new SarvamError("The calling agent is not answering right now. Try again in a moment.", 502);
  }
  return { url: body.url, reference_id: String(body.reference_id ?? "") };
}
