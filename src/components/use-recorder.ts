"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Saaras takes clips of up to 30 seconds, so longer speech is cut into pieces. */
const CLIP_MS = 28_000;
const MAX_CLIPS = 5;

type State = "idle" | "starting" | "listening" | "transcribing";
type Session = {
  stream: MediaStream;
  audio: AudioContext;
  recorder: MediaRecorder;
  timer: number;
  frame: number;
  clips: Promise<Heard>[];
  cancelled: boolean;
};

type Heard = { transcript: string; language: string | null };
const SILENCE: Heard = { transcript: "", language: null };

/** Dictate tidies a long retelling. Transcribe keeps the words as spoken. */
export type Listener = "/api/transcribe" | "/api/dictate";

async function transcribeClip(blob: Blob, listener: Listener): Promise<Heard> {
  const response = await fetch(listener, {
    method: "POST",
    headers: { "content-type": blob.type || "audio/webm" },
    body: blob,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Your voice could not be read. Try again.");
  return result;
}

export function useRecorder(handlers: {
  /** `complete` is false when part of the speech was lost. */
  onTranscript: (text: string, complete: boolean, language: string | null) => void;
  onError: (message: string) => void;
  onLevel: (level: number) => void;
}) {
  const [state, setState] = useState<State>("idle");
  const session = useRef<Session | null>(null);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  const release = useCallback((s: Session) => {
    clearTimeout(s.timer);
    cancelAnimationFrame(s.frame);
    s.stream.getTracks().forEach((track) => track.stop());
    void s.audio.close();
    latest.current.onLevel(0);
  }, []);

  const stop = useCallback(async () => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    setState("transcribing");
    await stopRecorder(s.recorder);
    release(s);

    const results = await Promise.allSettled(s.clips);
    if (s.cancelled) return;
    const heard = results.flatMap((r) =>
      r.status === "fulfilled" && r.value.transcript ? [r.value] : [],
    );
    const text = heard.map((h) => h.transcript).join(" ");
    const failed = results.find((r) => r.status === "rejected");
    setState("idle");
    if (failed) latest.current.onError((failed.reason as Error).message);
    else if (!text) latest.current.onError("I didn't hear anything. Tap the mic and speak again.");
    if (text) latest.current.onTranscript(text, !failed, heard[0].language);
  }, [release]);

  const start = useCallback(async (listener: Listener = "/api/transcribe") => {
    if (session.current) return;
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      setState("idle");
      latest.current.onError(
        "The microphone is blocked. Allow it in your browser's site settings, or type instead.",
      );
      return;
    }

    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(analyser);

    const s: Session = {
      stream,
      audio,
      recorder: null as unknown as MediaRecorder,
      timer: 0,
      frame: 0,
      clips: [],
      cancelled: false,
    };

    const beginClip = () => {
      const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const index = s.clips.length;
      let settle!: (text: Promise<Heard>) => void;
      s.clips[index] = new Promise<Heard>((resolve) => (settle = resolve));
      s.clips[index].catch(() => {}); // reported when recording stops
      recorder.ondataavailable = (event) => {
        settle(event.data.size && !s.cancelled ? transcribeClip(event.data, listener) : Promise.resolve(SILENCE));
      };
      recorder.start();
      const previous = s.recorder;
      s.recorder = recorder;
      // Start the next clip before ending this one, so no word falls between them.
      if (previous) void stopRecorder(previous);
      s.timer = window.setTimeout(() => {
        if (s.clips.length >= MAX_CLIPS) void stop();
        else beginClip();
      }, CLIP_MS);
    };

    const samples = new Uint8Array(analyser.fftSize);
    const measure = () => {
      analyser.getByteTimeDomainData(samples);
      const power = samples.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / samples.length;
      latest.current.onLevel(Math.min(1, Math.sqrt(power) * 5));
      s.frame = requestAnimationFrame(measure);
    };

    session.current = s;
    beginClip();
    measure();
    setState("listening");
  }, [stop]);

  useEffect(
    () => () => {
      const s = session.current;
      if (!s) return;
      s.cancelled = true;
      session.current = null;
      void stopRecorder(s.recorder);
      release(s);
    },
    [release],
  );

  return { state, start, stop };
}

function stopRecorder(recorder: MediaRecorder): Promise<void> {
  if (recorder.state === "inactive") return Promise.resolve();
  return new Promise((resolve) => {
    recorder.addEventListener("stop", () => resolve(), { once: true });
    recorder.stop();
  });
}
