"use client";

import { useEffect, useState } from "react";

/**
 * Loads data with explicit loading / error / retry states.
 * Pass a stable loader (useCallback) or null to skip. A new loader identity reloads.
 */
export function useResource<T>(load: (() => Promise<T>) | null) {
  const [result, setResult] = useState<{ loader?: unknown; data?: T; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!load) return;
    let active = true;
    load().then(
      (data) => active && setResult({ loader: load, data }),
      (error: unknown) => active && setResult({ loader: load, error: error ?? new Error("Request failed") }),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  const settled = result.loader === load;
  return {
    data: settled ? result.data : undefined,
    error: settled ? result.error : undefined,
    loading: !!load && !settled,
    retry: () => {
      setResult({});
      setAttempt((count) => count + 1);
    },
  };
}
