"use client";

import { utils } from "@anchor-lang/core";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useWallet } from "@/lib/client/wallet";
import { shopLoginMessage } from "@/lib/shopRules";
import type { DashboardView } from "@/lib/views";

/** JSON call to the app's own API; throws the route's `error` message on failure. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

type ShopState = {
  /** undefined while loading; the signed-in authority or null. */
  session: string | null | undefined;
  view: DashboardView | null;
  loadError: string | null;
  refresh(): Promise<void>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
};

const ShopContext = createContext<ShopState | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const [session, setSession] = useState<string | null | undefined>(undefined);
  const [view, setView] = useState<DashboardView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api<{ authority: string | null }>("GET", "/api/shop/session")
      .then((s) => setSession(s.authority))
      .catch(() => setSession(null));
  }, []);

  const ready = session !== undefined && session !== null && session === wallet.address;

  const refresh = useCallback(async () => {
    try {
      setView(await api<DashboardView>("GET", "/api/shop"));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load your shop");
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    api<DashboardView>("GET", "/api/shop")
      .then((v) => {
        if (!cancelled) {
          setView(v);
          setLoadError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not load your shop");
      });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const value = useMemo<ShopState>(
    () => ({
      session,
      view: ready ? view : null,
      loadError,
      refresh,
      async signIn() {
        const authority = wallet.address;
        if (!authority) throw new Error("Connect your wallet first");
        const message = shopLoginMessage(authority, Math.floor(Date.now() / 1000));
        const signature = await wallet.signMessage(new TextEncoder().encode(message));
        const s = await api<{ authority: string }>("POST", "/api/shop/session", {
          authority,
          message,
          signature: utils.bytes.bs58.encode(signature),
        });
        setView(null);
        setSession(s.authority);
      },
      async signOut() {
        await api("DELETE", "/api/shop/session").catch(() => undefined);
        setSession(null);
        setView(null);
        await wallet.disconnect();
      },
    }),
    [session, view, ready, loadError, refresh, wallet],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

const noop = async () => undefined;

/**
 * A fixed shop for the development preview: signed in as the view's authority, every action
 * resolves without doing anything.
 */
export function ShopFixtureProvider({ view, children }: { view: DashboardView; children: ReactNode }) {
  const value = useMemo<ShopState>(
    () => ({ session: view.authority, view, loadError: null, refresh: noop, signIn: noop, signOut: noop }),
    [view],
  );
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopState {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside <ShopProvider>");
  return ctx;
}
