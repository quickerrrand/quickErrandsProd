"use client";

import { useEffect, useRef } from "react";

export interface PollingOptions {
  enabled?: boolean;
  baseMs?: number;
  maxMs?: number;
}

/** Next delay: reset to base after success, double (capped) after failure. */
export function nextPollDelay(current: number, ok: boolean, baseMs: number, maxMs: number): number {
  return ok ? baseMs : Math.min(maxMs, Math.max(baseMs, current * 2));
}

/**
 * One polling loop per caller: runs `task` immediately, then again after each completion
 * (never overlapping), backs off on failure, and pauses while the tab is hidden or offline.
 * `task` should throw on failure so backoff applies.
 */
export function usePolling(task: () => Promise<unknown>, { enabled = true, baseMs = 5000, maxMs = 60000 }: PollingOptions = {}) {
  const taskRef = useRef(task);
  useEffect(() => {
    taskRef.current = task;
  });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let delay = baseMs;

    const paused = () => (typeof document !== "undefined" && document.hidden) || (typeof navigator !== "undefined" && navigator.onLine === false);

    const tick = async () => {
      timer = null;
      if (stopped || running || paused()) return;
      running = true;
      let ok = true;
      try {
        await taskRef.current();
      } catch {
        ok = false;
      }
      running = false;
      delay = nextPollDelay(delay, ok, baseMs, maxMs);
      if (!stopped && !paused()) timer = setTimeout(tick, delay);
    };

    const resume = () => {
      if (stopped || paused() || running) return;
      if (timer) clearTimeout(timer);
      delay = baseMs;
      void tick();
    };

    void tick();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [enabled, baseMs, maxMs]);
}
