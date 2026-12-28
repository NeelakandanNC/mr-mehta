"use client";

import type { ConversationAgent } from "@sarvam/voice-agents-sdk/browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/config";
import type { CallView } from "@/lib/cards";
import { CALL_MINUTES } from "@/lib/call";

/** Louder than this is speech. Between 0 and 1. */
const SPEECH = 0.02;

type State = "ready" | "connecting" | "live" | "ended";

/** Runs one live conversation with the calling agent in the browser. */
export function useCall(onError: (message: string) => void) {
  const [state, setState] = useState<State>("ready");
  const [talking, setTalking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const agent = useRef<ConversationAgent | null>(null);
  /** Sarvam's name for the call, needed to ask for its notes. */
  const callId = useRef<string | null>(null);
  const quiet = useRef(0);

  const hangUp = useCallback(async () => {
    const current = agent.current;
    if (!current) return;
    agent.current = null;
    callId.current = current.getInteractionId() ?? null;
    setTalking(false);
    setState("ended");
    await current.stop().catch(() => {});
  }, []);

  useEffect(() => () => {
    const current = agent.current;
    agent.current = null;
    void current?.stop().catch(() => {});
  }, []);

  useEffect(() => {
    if (state !== "live") return;
    const started = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - started) / 1000);
      setSeconds(passed);
      if (passed >= CALL_MINUTES * 60) void hangUp();
    }, 1000);
    return () => clearInterval(timer);
  }, [state, hangUp]);

  const start = useCallback(async (call: CallView) => {
    setState("connecting");
    callId.current = null;
    setSeconds(0);
    setMuted(false);
    try {
      const kit = await import("@sarvam/voice-agents-sdk/browser");
      const next = new kit.ConversationAgent({
        apiKey: "", // the server holds the key and hands back a one-time address
        baseUrl: `${location.origin}/api/call/`,
        audioInterface: new kit.BrowserAudioInterface(),
        config: {
          org_id: "mr-mehta",
          workspace_id: "mr-mehta",
          app_id: "caller",
          user_identifier_type: "custom",
          user_identifier: call.caller,
          interaction_type: kit.InteractionType.CALL,
          input_sample_rate: 16000,
          output_sample_rate: 16000,
          initial_language_name: call.language as never,
          agent_variables: {
            agent_name: APP_NAME,
            user_name: call.name.trim() || "my client",
            institution_name: call.institution,
            contact_name: "",
            task_type: call.about,
            request_details: call.details,
            investment_context: "",
            callback_number: "",
          },
        },
        // The agent sends quiet audio between sentences, so its loudness tells when it speaks.
        audioLevelCallback: ({ direction, rms }) => {
          if (direction !== "output") return;
          quiet.current = rms > SPEECH ? 0 : quiet.current + 1;
          if (quiet.current === 0) setTalking(true);
          else if (quiet.current > 6) setTalking(false);
        },
        endCallback: async () => {
          if (agent.current === next) await hangUp();
        },
      });
      agent.current = next;
      await next.start();
      if (!(await next.waitForConnect(12))) throw new Error();
      if (agent.current === next) setState("live");
    } catch (error) {
      const current = agent.current;
      agent.current = null;
      await current?.stop().catch(() => {});
      setState("ready");
      const name = error instanceof Error ? error.name : "";
      onError(
        name === "NotAllowedError" || name === "NotFoundError"
          ? "The microphone is blocked. Allow it in your browser's site settings, then start the call again."
          : name === "RateLimitError"
            ? "Today's calls are used up. Try again tomorrow."
            : "The call could not start. Try again in a moment.",
      );
    }
  }, [hangUp, onError]);

  const mute = useCallback(() => {
    const current = agent.current;
    if (!current) return;
    if (muted) current.unmute();
    else current.mute();
    setMuted(!muted);
  }, [muted]);

  return { state, callId, talking, muted, seconds, start, hangUp, mute };
}
