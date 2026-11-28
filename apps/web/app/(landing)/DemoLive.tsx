"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PublicLedger } from "@/lib/research/contract";

const POLL_MS = 5_000;

/** "error": the first read failed; blocks say so and polling keeps trying. */
export type LiveStatus = "loading" | "ok" | "error";

type Live = {
  ledger: PublicLedger | null;
  status: LiveStatus;
  /** True when the last poll failed after an earlier one worked. */
  stale: boolean;
};

const LiveContext = createContext<Live>({ ledger: null, status: "loading", stale: false });

/** The public research ledger for every live block on the landing page. */
export function useLive(): Live {
  return useContext(LiveContext);
}

/**
 * Holds the public research ledger and re-reads `/api/research/ledger` every
 * 5 s while the tab is visible. Polls after a failed first load too, so the
 * page recovers on its own. Never shows made-up figures.
 */
export function LiveProvider({
  initial,
  status: initialStatus,
  children,
}: {
  initial: PublicLedger | null;
  status: LiveStatus;
  children: ReactNode;
}) {
  const [ledger, setLedger] = useState(initial);
  const [status, setStatus] = useState<LiveStatus>(initialStatus);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (initialStatus === "loading") return;
    let cancelled = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/research/ledger", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as PublicLedger;
        if (!cancelled) {
          setLedger(next);
          setStatus("ok");
          setStale(false);
        }
      } catch {
        if (!cancelled) setStale(true);
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [initialStatus]);

  return <LiveContext.Provider value={{ ledger, status, stale }}>{children}</LiveContext.Provider>;
}
