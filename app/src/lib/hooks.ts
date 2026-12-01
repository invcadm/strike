"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { POLL_MS } from "./config";

export interface Polled<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  updatedAt: number | null;
  refresh: () => Promise<void>;
}

/**
 * Poll `fn` every `ms` (never faster than POLL_MS). Pauses while the tab is hidden and
 * refreshes on return if stale. `key === null` disables it; a new key resets the data.
 * Runs only in the browser (effects), so nothing hits the RPC during SSR.
 */
export function usePoll<T>(key: string | null, fn: () => Promise<T>, ms = POLL_MS): Polled<T> {
  const interval = Math.max(ms, POLL_MS);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [state, setState] = useState<{ data?: T; error: string | null; loading: boolean; updatedAt: number | null }>({
    error: null,
    loading: key !== null,
    updatedAt: null,
  });
  const keyRef = useRef(key);
  const inflight = useRef(false);
  const updatedAtRef = useRef<number | null>(null);

  const run = useCallback(async () => {
    const k = keyRef.current;
    if (k === null || inflight.current) return;
    inflight.current = true;
    try {
      const data = await fnRef.current();
      if (keyRef.current !== k) return;
      const now = Date.now();
      updatedAtRef.current = now;
      setState({ data, error: null, loading: false, updatedAt: now });
    } catch (e) {
      if (keyRef.current !== k) return;
      const msg = e instanceof Error ? e.message : String(e);
      setState((s) => ({ ...s, error: msg.slice(0, 200), loading: false }));
    } finally {
      inflight.current = false;
    }
  }, []);

  useEffect(() => {
    keyRef.current = key;
    updatedAtRef.current = null;
    setState({ error: null, loading: key !== null, updatedAt: null });
    if (key === null) return;
    void run();
    const id = setInterval(() => {
      if (!document.hidden) void run();
    }, interval);
    const onVis = () => {
      if (!document.hidden && Date.now() - (updatedAtRef.current ?? 0) >= interval) void run();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [key, interval, run]);

  return { data: state.data, error: state.error, loading: state.loading, updatedAt: state.updatedAt, refresh: run };
}

/** Wall clock in seconds, ticking every `ms` (default 1s). 0 during SSR. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Math.floor(Date.now() / 1000));
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
