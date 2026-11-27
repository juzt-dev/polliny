"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ShopView } from "@/lib/views";
import { stepExample } from "./example";

const POLL_MS = 5_000;
const STEP_MS = 4_000;

/** "example": devnet did not answer, so the view holds example figures until a poll works. */
export type LiveStatus = "loading" | "ok" | "error" | "example";

type Live = {
  view: ShopView | null;
  status: LiveStatus;
  /** True when the last poll failed after an earlier one worked. */
  stale: boolean;
};

const LiveContext = createContext<Live>({ view: null, status: "loading", stale: false });

/** The demo shop's live state for every block on /demo. */
export function useLive(): Live {
  return useContext(LiveContext);
}

/**
 * Holds the demo shop view and re-reads `/api/demo` every 5 s while the tab is
 * visible. Polls after a failed first load too, so the page recovers on its own.
 */
export function LiveProvider({
  initial,
  status: initialStatus,
  children,
}: {
  initial: ShopView | null;
  status: LiveStatus;
  children: ReactNode;
}) {
  const [view, setView] = useState(initial);
  const [status, setStatus] = useState<LiveStatus>(initialStatus);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (initialStatus === "loading") return;
    let cancelled = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/demo", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as ShopView;
        if (!cancelled) {
          setView(next);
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

  // Example mode: play the shop forward every few seconds until live data arrives.
  useEffect(() => {
    if (status !== "example") return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setView((v) => (v ? stepExample(v, Date.now(), Math.random()) : v));
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [status]);

  return <LiveContext.Provider value={{ view, status, stale }}>{children}</LiveContext.Provider>;
}
