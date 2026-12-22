"use client";

import { useEffect, useState } from "react";

type WakeLockSentinelLike = { released: boolean; release: () => Promise<void>; addEventListener: (type: "release", listener: () => void) => void };
type WakeLockApi = { request: (type: "screen") => Promise<WakeLockSentinelLike> };

function wakeLockApi(): WakeLockApi | null {
  return typeof navigator !== "undefined" && "wakeLock" in navigator ? (navigator as unknown as { wakeLock: WakeLockApi }).wakeLock : null;
}

/**
 * Keeps the screen on while `enabled` (Screen Wake Lock API). Browsers drop the lock when the tab
 * is hidden, so it is re-requested whenever the page becomes visible again.
 */
export function useWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const [supported] = useState(() => wakeLockApi() !== null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const api = wakeLockApi();
    if (!enabled || !api) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let stopped = false;

    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const lock = await api.request("screen");
        if (stopped) {
          await lock.release().catch(() => undefined);
          return;
        }
        sentinel = lock;
        setActive(true);
        lock.addEventListener("release", () => setActive(false));
      } catch {
        // Denied (battery saver, permissions policy): the banner still tells the runner to keep the screen on.
        setActive(false);
      }
    };
    const onVisibility = () => void acquire();

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => undefined);
      setActive(false);
    };
  }, [enabled]);

  return { supported, active };
}
