"use client";

import { useEffect, useRef, type RefObject } from "react";

import type { Playback } from "@/lib/media";

/** Loads a file directly, or an HLS stream through hls.js where the browser needs it. */
export function useSource(
  ref: RefObject<HTMLVideoElement | null>,
  playback: Playback,
  onError: () => void,
): void {
  const { kind, url } = playback;
  const failed = useRef(onError);
  useEffect(() => {
    failed.current = onError;
  });

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    if (kind === "file" || element.canPlayType("application/vnd.apple.mpegurl")) {
      element.src = url;
      return undefined;
    }

    let stop: (() => void) | undefined;
    let cancelled = false;
    // Only members watching a stream need this library.
    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled) return;
      if (!Hls.isSupported()) return failed.current();
      const hls = new Hls();
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) failed.current();
      });
      hls.loadSource(url);
      hls.attachMedia(element);
      stop = () => hls.destroy();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [ref, kind, url]);
}

const HEARTBEAT_MS = 10_000;

/**
 * Reports time actually played, separately from the playhead position, every
 * ten seconds and whenever playback stops or the page goes away (PRA-1).
 */
export function useProgressReports(videoId: string, enabled: boolean) {
  const played = useRef(0);
  const position = useRef<number | null>(null);
  const sent = useRef<number | null>(null);

  const actions = useRef({
    /** Call on every time update while playing. */
    tick(time: number) {
      const step = position.current === null ? 0 : time - position.current;
      // Normal playback moves in small steps; a larger jump is a seek.
      if (step > 0 && step < 2) played.current += step;
      position.current = time;
    },
    moveTo(time: number) {
      position.current = time;
    },
    report() {
      if (!enabled || position.current === null) return;
      if (played.current < 0.5 && sent.current === position.current) return;
      const body = JSON.stringify({
        videoId,
        played: played.current,
        position: position.current,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      played.current = 0;
      sent.current = position.current;
      // `keepalive` lets the request finish while the page is closing.
      void fetch("/api/progress", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => undefined);
    },
  }).current;

  useEffect(() => {
    const timer = setInterval(() => {
      if (played.current >= 1) actions.report();
    }, HEARTBEAT_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") actions.report();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      actions.report();
    };
  }, [actions]);

  return actions;
}
