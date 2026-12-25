"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Plays one reply at a time. */
export function useSpeaker(onError: (message: string) => void) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const stop = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  }, []);
  useEffect(() => stop, [stop]);

  /** `auto` replies stay quiet about failures: the text is already on screen. */
  const play = useCallback(
    (id: string, spoken: string | null, auto = false) => {
      stop();
      const query = new URLSearchParams({ id, ...(spoken && { spoken }) });
      const next = new Audio(`/api/speak?${query}`);
      const finish = () => {
        if (audio.current === next) stop();
      };
      audio.current = next;
      next.onended = finish;
      setPlaying(id);
      next.play().catch(() => {
        if (audio.current !== next) return; // stopped on purpose
        finish();
        if (!auto) onError("That reply can't be read aloud right now.");
      });
    },
    [onError, stop],
  );

  return { playing, play, stop };
}
