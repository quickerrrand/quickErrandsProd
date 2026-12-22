"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";

export interface QueryState<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

interface AdminContextType {
  notificationMessage: string | null;
  notify: (msg: string) => void;
  cache: Record<string, QueryState<unknown>>;
  load: (key: string, fetcher: () => Promise<unknown>) => Promise<void>;
  setData: (key: string, update: (prev: unknown) => unknown) => void;
}

const AdminContext = createContext<AdminContextType | null>(null);

export function errorMessage(err: unknown, fallback = "The server rejected this request."): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/** Holds live admin data for the whole /admin layout so it survives page navigation. No mock data. */
export function AdminProvider({ children }: { children: ReactNode }) {
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, QueryState<unknown>>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setNotificationMessage(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotificationMessage(null), 4500);
  }, []);

  const load = useCallback(async (key: string, fetcher: () => Promise<unknown>) => {
    setCache((prev) => ({ ...prev, [key]: { ...prev[key], loading: true, error: undefined } }));
    try {
      const data = await fetcher();
      setCache((prev) => ({ ...prev, [key]: { data, loading: false } }));
    } catch (err) {
      setCache((prev) => ({ ...prev, [key]: { ...prev[key], loading: false, error: errorMessage(err, "Could not load live data.") } }));
    }
  }, []);

  const setData = useCallback((key: string, update: (prev: unknown) => unknown) => {
    setCache((prev) => ({ ...prev, [key]: { ...prev[key], loading: false, data: update(prev[key]?.data) } }));
  }, []);

  const value = useMemo(
    () => ({ notificationMessage, notify, cache, load, setData }),
    [notificationMessage, notify, cache, load, setData],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("useAdmin must be used within an AdminProvider");
  return context;
}

/** Loads `fetcher` once per key (cached in the provider); `reload` refetches. */
export function useAdminQuery<T>(key: string, fetcher: () => Promise<T>) {
  const { cache, load, setData } = useAdmin();
  const state = (cache[key] ?? { loading: true }) as QueryState<T>;
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });
  const started = cache[key] !== undefined;
  useEffect(() => {
    if (!started) void load(key, () => fetcherRef.current());
  }, [key, started, load]);
  const reload = useCallback(() => load(key, () => fetcherRef.current()), [key, load]);
  const update = useCallback((fn: (prev: T | undefined) => T) => setData(key, (p) => fn(p as T | undefined)), [key, setData]);
  return { ...state, reload, update };
}
