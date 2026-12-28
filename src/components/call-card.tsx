"use client";

import { useState } from "react";
import { APP_NAME } from "@/config";
import { api } from "@/lib/api";
import { CALL_LANGUAGES, CALL_MINUTES } from "@/lib/call";
import type { CallView } from "@/lib/cards";
import { useCall } from "./use-call";

export type SpokenReply = { id: string; text: string };
type Line = { who: "agent" | "bank"; text: string };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** A call the agent is ready to make: check what it will say, start it, read along, get notes. */
export function CallCard({ call: first, onReply }: { call: CallView; onReply: (reply: SpokenReply) => void }) {
  const [call, setCall] = useState(first);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [noted, setNoted] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const { state, callId, talking, muted, seconds, start, hangUp, mute } = useCall(setError);

  async function writeNotes() {
    setWriting(true);
    setError(null);
    try {
      const { said, reply } = await api<{ said: Line[]; reply: SpokenReply | null }>("/api/call/notes", "POST", {
        institution: call.institution,
        call: callId.current,
      });
      setLines(said);
      if (reply) onReply(reply);
      else setError(`Nothing was heard from ${call.institution}, so there are no notes.`);
      setNoted(true);
    } catch (e) {
      setError((e as Error).message);
    }
    setWriting(false);
  }

  const change = (part: Partial<CallView>) => setCall((c) => ({ ...c, ...part }));
  const live = state === "live";

  return (
    <section className="rounded-md border border-rule bg-sheet" aria-label={`Call to ${call.institution}`}>
      <header className="flex items-baseline justify-between gap-4 border-b border-rule px-4 py-3">
        <h3 className="min-w-0 font-semibold break-words">
          {live ? "On a call with" : state === "ended" ? "Call ended with" : "Call"} {call.institution}
        </h3>
        {(live || state === "ended") && <span className="amount text-lg">{clock(seconds)}</span>}
      </header>

      {state === "ready" && (
        <form
          className="flex flex-col gap-3 px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            void start(call);
          }}
        >
          <label className="text-[15px]">
            What the caller will ask and say
            <textarea className="field mt-1 field-sizing-content min-h-24" maxLength={700} required value={call.details} onChange={(e) => change({ details: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[15px]">
              Calling for
              <input className="field mt-1" maxLength={40} placeholder="Your name" value={call.name} onChange={(e) => change({ name: e.target.value })} />
            </label>
            <label className="text-[15px]">
              Starts in
              <select className="field mt-1" value={call.language} onChange={(e) => change({ language: e.target.value })}>
                {CALL_LANGUAGES.map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
          </div>
          <p className="text-[15px] text-ink-soft">
            Phone lines are not switched on yet, so the call runs here. You, or someone beside you, answer as {call.institution}. Never say an OTP, PIN or password. Sarvam records the call to write it up.
          </p>
          <button className="button button-cloth self-start">Start the call</button>
        </form>
      )}

      {state !== "ready" && (
        <div className="px-4 py-4">
          <p role="status" className="text-[15px] text-ink-soft">
            {state === "connecting" ? "Connecting. Allow the microphone if you're asked."
              : live ? (muted ? "You are muted." : talking ? `${APP_NAME} is speaking.` : `Answer as ${call.institution}.`)
              : seconds >= CALL_MINUTES * 60 ? `Calls end by themselves after ${CALL_MINUTES} minutes.`
              : lines.length ? "What was said:" : "Get notes to see what was said."}
          </p>
          {lines.length > 0 && (
            <ol className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto" aria-label="What was said">
              {lines.map((line, i) => (
                <li key={i} className={line.who === "agent" ? "border-l-3 border-cloth pl-3" : "border-l-3 border-rule pl-3"}>
                  <span className="block text-sm text-ink-soft">{line.who === "agent" ? APP_NAME : call.institution}</span>
                  {line.text}
                </li>
              ))}
            </ol>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {live && (
              <>
                <button className="button button-cloth" onClick={() => void hangUp()}>End the call</button>
                <button className="button" aria-pressed={muted} onClick={mute}>{muted ? "Unmute" : "Mute"}</button>
              </>
            )}
            {state === "ended" && (
              <>
                {!noted && (
                  <button className="button button-cloth" disabled={writing} onClick={() => void writeNotes()}>
                    {writing ? "Writing notes, about half a minute…" : "Get notes from this call"}
                  </button>
                )}
                <button className="button" onClick={() => { setError(null); setNoted(false); setLines([]); void start(call); }}>Call again</button>
              </>
            )}
          </div>
        </div>
      )}
      {error && <p role="alert" className="px-4 pb-4 font-medium text-cloth">{error}</p>}
    </section>
  );
}
