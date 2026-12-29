"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/config";
import type { Card, EntryView, ReviewView } from "@/lib/cards";
import { api } from "@/lib/api";
import { sendFile } from "@/lib/send-file";
import type { ChatEvent } from "@/lib/chat-events";
import { ApprovalCard } from "./approval-card";
import { CallCard, type SpokenReply } from "./call-card";
import { EntryCard } from "./entry-card";
import { ImportReview, PasswordForm } from "./import-review";
import { PitchCard } from "./pitch-card";
import { PlanCard } from "./plan-card";
import { FamilySheet } from "./family-sheet";
import { HoldingList } from "./holding-list";
import { MixBar } from "./charts";
import { InstantChart } from "./instant-chart";
import { SpendingChart } from "./spending-chart";
import { TaxSheet } from "./tax-sheet";
import { speechLanguage, wordsToSpeak } from "@/lib/speech";
import { useRecorder } from "./use-recorder";
import { useSpeaker } from "./use-speaker";

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards: Card[];
  error?: string;
  /** The id the server saved this reply under, when it differs from the one on screen. */
  savedId?: string;
  /** The language the user was speaking when they asked. */
  spoken?: string | null;
  /** What the wait is for. */
  waitingFor?: string;
  /** Rows from a file, not saved yet. */
  review?: ReviewView;
  /** A locked PDF that needs its password. */
  locked?: File;
};

type Reply = { id: string; cards: Card[] };

const EXAMPLES = [
  { lang: "en", text: "Paid 450 for lunch on UPI and 2,000 cash for petrol" },
  { lang: "ta", text: "இந்த மாசம் பணம் எங்கே போச்சு?" },
  { lang: "hi", text: "कल सब्ज़ी के 320 रुपये दिए" },
  { lang: "en", text: "How can I pay less tax?" },
  { lang: "en", text: "Call my bank and ask what closing my FD early will cost" },
];

export function Chat({
  initialMessages,
  today,
  onCard,
  onChanged,
}: {
  initialMessages: Message[];
  today: string;
  /** A new card arrived, so the fixed pages should catch up. */
  onCard: (card: Card) => void;
  /** Something was edited or removed on a card. */
  onChanged: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** The next message retells a sales call. */
  const [pitching, setPitching] = useState(false);
  /** On a phone, the less used buttons stay folded away. */
  const [extras, setExtras] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const mic = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const update = useCallback((id: string, change: (m: Message) => Message) => {
    setMessages((all) => all.map((m) => (m.id === id ? change(m) : m)));
  }, []);

  /** An edit or undo must show on every card that holds the entry. */
  const applyEntries = useCallback((changed: EntryView[]) => {
    const byId = new Map(changed.map((e) => [e.id, e]));
    setMessages((all) =>
      all.map((m) => ({
        ...m,
        cards: m.cards.map((c) =>
          c.type === "entries"
            ? { ...c, entries: c.entries.map((e) => byId.get(e.id) ?? e) }
            : c,
        ),
      })),
    );
  }, []);

  const speaker = useSpeaker(setNotice);
  const { play, stop: hush } = speaker;

  /** What came of a call or an approved action. */
  const addReply = useCallback((reply: SpokenReply) => {
    setMessages((all) => [...all, { ...reply, role: "assistant", cards: [] }]);
  }, []);

  const send = useCallback(
    async (text: string, via: "voice" | "text", language: string | null = null) => {
      const id = crypto.randomUUID();
      const replyId = crypto.randomUUID();
      setBusy(true);
      setNotice(null);
      hush();
      setMessages((all) => [
        ...all,
        { id, role: "user", text, cards: [] },
        { id: replyId, role: "assistant", text: "", cards: [], spoken: language },
      ]);

      let finished = false;
      const handle = (event: ChatEvent) => {
        switch (event.type) {
          case "text":
            return update(replyId, (m) => ({ ...m, text: m.text + event.delta }));
          case "text_reset":
            return update(replyId, (m) => ({ ...m, text: "" }));
          case "card":
            if (event.card.type === "entries") applyEntries(event.card.entries);
            onCard(event.card);
            return update(replyId, (m) => ({ ...m, cards: [...m.cards, event.card] }));
          case "error":
            return update(replyId, (m) => ({ ...m, error: event.message }));
          case "done":
            finished = true;
            update(replyId, (m) => ({ ...m, savedId: event.id }));
            // Someone who spoke gets a spoken answer.
            if (via === "voice" && speechLanguage(event.text, language)) play(event.id, language, true);
        }
      };

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id, text, via, language }),
        });
        if (!response.ok || !response.body) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error);
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split("\n");
          buffer = lines.pop()!;
          for (const line of lines) handle(JSON.parse(line));
          if (done) break;
        }
        if (!finished) throw new Error();
      } catch (error) {
        const message =
          (error instanceof Error && !(error instanceof TypeError) && error.message) ||
          "The connection dropped. Reload to see what was saved before sending again.";
        update(replyId, (m) => ({ ...m, error: message }));
      }
      setBusy(false);
    },
    [applyEntries, hush, onCard, play, update],
  );

  /** Puts a finished reply on screen and lets the pages catch up. */
  const finish = useCallback(
    (replyId: string, reply: Reply) => {
      update(replyId, (m) => ({ ...m, cards: reply.cards, savedId: reply.id, review: undefined }));
      reply.cards.forEach(onCard);
    },
    [onCard, update],
  );

  const askAboutPitch = useCallback(
    async (text: string, language: string | null = null) => {
      const id = crypto.randomUUID();
      const replyId = crypto.randomUUID();
      hush();
      setBusy(true);
      setNotice(null);
      setPitching(false);
      setMessages((all) => [
        ...all,
        { id, role: "user", text, cards: [] },
        { id: replyId, role: "assistant", text: "", cards: [], waitingFor: "Going through what they said…" },
      ]);
      try {
        const reply = await api<Reply>("/api/pitch", "POST", { id, text, language });
        finish(replyId, reply);
        if (language && speechLanguage(wordsToSpeak({ ...reply, text: "" }), language)) play(reply.id, language, true);
      } catch (error) {
        update(replyId, (m) => ({ ...m, error: (error as Error).message }));
      }
      setBusy(false);
    },
    [finish, hush, play, update],
  );

  const read = useCallback(
    async (replyId: string, file: File, password?: string) => {
      setBusy(true);
      update(replyId, (m) => ({ ...m, locked: undefined, error: undefined }));
      const result = await sendFile(file, password);
      update(replyId, (m) =>
        "review" in result
          ? { ...m, review: result.review }
          : { ...m, error: result.error, locked: result.needsPassword ? file : undefined },
      );
      setBusy(false);
    },
    [update],
  );

  function addFile(file: File) {
    const replyId = crypto.randomUUID();
    setNotice(null);
    setMessages((all) => [
      ...all,
      { id: crypto.randomUUID(), role: "user", text: file.name, cards: [] },
      { id: replyId, role: "assistant", text: "", cards: [], waitingFor: "Reading your file. A long statement can take a minute…" },
    ]);
    void read(replyId, file);
  }

  const recorder = useRecorder({
    onTranscript: (text, complete, language) => {
      // Never act on half of what someone said. Let them fix it first.
      if (complete && !busy) void (pitching ? askAboutPitch(text, language) : send(text, "voice", language));
      else setDraft(text);
    },
    onError: setNotice,
    onLevel: (level) => mic.current?.style.setProperty("--level", level.toFixed(2)),
  });

  function submit() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    void (pitching ? askAboutPitch(text) : send(text, "text"));
  }

  const listening = recorder.state === "listening";
  const empty = messages.length === 0;
  const status = {
    idle: pitching
      ? "What did they try to sell you? Tell me everything you remember, in any language."
      : empty ? "Tap and speak in any Indian language" : null,
    starting: "Waiting for the microphone…",
    listening: "Listening. Tap again when you're done.",
    transcribing: "Writing down what you said…",
  }[recorder.state];

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto" role="log" aria-label="Conversation">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 px-4 py-6 lg:gap-6 lg:px-5 lg:py-8">
          {empty ? (
            <div className="my-auto">
              <h1 className="text-3xl leading-tight font-bold [font-stretch:112%] sm:text-4xl">
                What happened to your money today?
              </h1>
              <ul className="mt-6 border-t border-rule">
                {EXAMPLES.map((example) => (
                  <li key={example.text} className="border-b border-rule">
                    <button
                      lang={example.lang}
                      className="w-full py-3 text-left text-ink-soft hover:text-ink"
                      onClick={() => {
                        setDraft(example.text);
                        input.current?.focus();
                      }}
                    >
                      {example.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            messages.map((message, index) => (
              <MessageView
                key={message.id}
                message={message}
                today={today}
                waiting={busy && index === messages.length - 1}
                speaking={speaker.playing === (message.savedId ?? message.id)}
                onSpeak={() => speaker.play(message.savedId ?? message.id, message.spoken ?? null)}
                onHush={hush}
                onPassword={(password) => message.locked && void read(message.id, message.locked, password)}
                onSaved={(reply) => finish(message.id, reply)}
                onDismiss={() => update(message.id, (m) => ({ ...m, review: undefined, text: "Nothing was saved from this file." }))}
                onReply={addReply}
                onEntries={(entries) => {
                  applyEntries(entries);
                  onChanged();
                }}
              />
            ))
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="border-t border-rule bg-sheet px-3 pt-3 pb-3 lg:px-5 lg:pb-4">
        <div className="mx-auto w-full max-w-2xl">
          <p role="status" className={`text-center text-[15px] ${notice ? "font-medium text-cloth" : "text-ink-soft"} ${notice || status ? "mb-3" : ""}`}>
            {notice ?? status}
          </p>
          <form
            className={`flex gap-2 lg:gap-4 ${empty ? "flex-col-reverse items-center" : "items-center"}`}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="flex w-full min-w-0 items-end gap-1 rounded-md border border-rule bg-white p-1.5 has-[textarea:focus-visible]:border-ink-soft has-[textarea:focus-visible]:ring-3 has-[textarea:focus-visible]:ring-turmeric">
              <button
                type="button"
                className="grid size-10 shrink-0 place-items-center rounded text-ink-soft lg:hidden"
                aria-label="Add a file or check a sales call"
                aria-expanded={extras}
                onClick={() => setExtras(!extras)}
              >
                <svg viewBox="0 0 24 24" className={`size-6 transition-transform ${extras ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              <textarea
                ref={input}
                rows={1}
                value={draft}
                maxLength={4000}
                aria-label="Message"
                placeholder="Or type here"
                className="field-sizing-content max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 outline-none lg:px-2"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  // Indian-language keyboards use Enter to pick a word.
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
              <button className={`button button-cloth min-h-10 ${draft.trim() ? "" : "hidden lg:block"}`} disabled={busy || !draft.trim()}>
                Send
              </button>
            </div>
            <button
              ref={mic}
              type="button"
              className={`mic shrink-0 ${empty ? "my-1 size-24 lg:my-2 lg:size-28" : "size-14 lg:size-16"}`}
              data-listening={listening}
              aria-pressed={listening}
              aria-label={listening ? "Stop and send" : "Speak"}
              disabled={busy || recorder.state === "starting" || recorder.state === "transcribing"}
              onClick={() => {
                setNotice(null);
                hush(); // or the mic would hear the reply
                void (listening ? recorder.stop() : recorder.start(pitching ? "/api/dictate" : "/api/transcribe"));
              }}
            >
              {listening ? <StopIcon /> : <MicIcon />}
            </button>
          </form>
          <div className={`${extras ? "" : "hidden"} lg:block`}>
          <div className="mt-3 flex flex-wrap justify-center gap-2 text-[15px]">
            <button type="button" className="button" disabled={busy} onClick={() => picker.current?.click()}>
              Add a statement or photo
            </button>
            <button
              type="button"
              className={`button ${pitching ? "button-cloth" : ""}`}
              aria-pressed={pitching}
              disabled={busy || recorder.state !== "idle"}
              onClick={() => {
                setPitching(!pitching);
                setExtras(false);
              }}
            >
              Check a sales call
            </button>
            <input
              ref={picker}
              type="file"
              hidden
              aria-label="Statement or photo"
              accept="application/pdf,image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = ""; // so the same file can be chosen again
                setExtras(false);
                if (file) addFile(file);
              }}
            />
          </div>
          <p className="mt-2 text-center text-sm text-ink-soft">
            Files are read by Sarvam, which may keep them for up to 45 days. {APP_NAME} keeps only the rows you save.
          </p>
          </div>
        </div>
      </div>
    </main>
  );
}

function MessageView({
  message,
  today,
  waiting,
  speaking,
  onSpeak,
  onHush,
  onEntries,
  onReply,
  onPassword,
  onSaved,
  onDismiss,
}: {
  message: Message;
  today: string;
  waiting: boolean;
  speaking: boolean;
  onSpeak: () => void;
  onHush: () => void;
  onEntries: (entries: EntryView[]) => void;
  onReply: (reply: SpokenReply) => void;
  onPassword: (password: string) => void;
  onSaved: (reply: Reply) => void;
  onDismiss: () => void;
}) {
  if (message.role === "user") {
    return (
      <p className="ml-auto max-w-[85%] rounded-md bg-ink px-4 py-2.5 whitespace-pre-wrap text-white">
        {message.text}
      </p>
    );
  }
  const words = wordsToSpeak(message);
  return (
    <div className="flex flex-col gap-3">
      {message.cards.map((card, index) => (
        <CardView key={index} card={card} today={today} onEntries={onEntries} onReply={onReply} />
      ))}
      {message.review && <ImportReview review={message.review} today={today} onSaved={onSaved} onDismiss={onDismiss} />}
      {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
      {words && !waiting && speechLanguage(words, message.spoken) && (
        <button
          className="-mt-1 flex items-center gap-1.5 self-start text-[15px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
          onClick={speaking ? onHush : onSpeak}
        >
          <SpeakerIcon />
          {speaking ? "Stop" : "Listen"}
        </button>
      )}
      {waiting && !message.text && <p className="text-ink-soft">{message.waitingFor ?? "Checking your book…"}</p>}
      {message.error && (
        <p role="alert" className="font-medium text-cloth">
          {message.error}
        </p>
      )}
      {message.locked && <PasswordForm onSubmit={onPassword} />}
    </div>
  );
}

function CardView({
  card,
  today,
  onEntries,
  onReply,
}: {
  card: Card;
  today: string;
  onEntries: (entries: EntryView[]) => void;
  onReply: (reply: SpokenReply) => void;
}) {
  switch (card.type) {
    case "entries":
      return <EntryCard card={card} today={today} onChange={onEntries} />;
    case "spending":
      return <SpendingChart spending={card.spending} />;
    case "chart":
      return <InstantChart chart={card.chart} />;
    case "holdings":
      return card.holdings.length === 0 ? null : (
        <section className="rounded-md border border-rule bg-sheet" aria-label="Investments">
          <h3 className="border-b border-rule px-4 py-2 font-semibold">In your investments</h3>
          <HoldingList holdings={card.holdings} />
        </section>
      );
    case "portfolio":
      return (
        <section className="rounded-md border border-rule bg-sheet" aria-label="Your investments">
          <header className="flex items-baseline justify-between gap-4 border-b border-rule px-4 py-3">
            <h3 className="font-semibold">Invested, worth today</h3>
            <span className="amount text-3xl">{card.portfolio.value}</span>
          </header>
          <div className="px-4 py-3">
            <MixBar mix={card.portfolio.mix} />
          </div>
        </section>
      );
    case "tax":
      return <TaxSheet tax={card.tax} />;
    case "family":
      return <FamilySheet family={card.family} />;
    case "plan":
      return <PlanCard plan={card.plan} />;
    case "pitch":
      return <PitchCard pitch={card.pitch} />;
    case "approval":
      return <ApprovalCard approval={card.approval} onReply={onReply} />;
    case "call":
      return <CallCard call={card.call} onReply={onReply} />;
  }
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-2/5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-2/5" fill="currentColor" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  );
}
