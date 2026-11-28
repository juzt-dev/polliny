"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { researchApi, signText } from "@/lib/client/research";
import { useWallet, type WalletState } from "@/lib/client/wallet";
import { sponsorLoginMessage } from "@/lib/research/login";

export type SponsorSession = {
  /** undefined while loading; the signed-in wallet or null. */
  session: string | null | undefined;
  /** Signed in with the wallet that is connected right now. */
  ready: boolean;
  error: string | null;
  busy: boolean;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  wallet: WalletState;
};

/** Sponsor sign-in for the research console: a signed message buys a 12 h cookie (`/api/research/session`). */
function useSponsorSessionState(): SponsorSession {
  const wallet = useWallet();
  const [session, setSession] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    researchApi<{ sponsor: string | null }>("GET", "/api/research/session")
      .then((s) => setSession(s.sponsor))
      .catch(() => setSession(null));
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      // The address only updates on the next render, so connecting is its own step.
      const address = wallet.address;
      if (!address) throw new Error("Connect your wallet first");
      const message = sponsorLoginMessage(address, Math.floor(Date.now() / 1000));
      const signature = await signText(wallet.signMessage, message);
      const res = await researchApi<{ sponsor: string }>("POST", "/api/research/session", {
        sponsor: address,
        message,
        signature,
      });
      setSession(res.sponsor);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }, [wallet]);

  const signOut = useCallback(async () => {
    await researchApi("DELETE", "/api/research/session").catch(() => undefined);
    setSession(null);
  }, []);

  const ready = Boolean(session) && session === wallet.address;
  return { session, ready, error, busy, signIn, signOut, wallet };
}

const SponsorSessionContext = createContext<SponsorSession | null>(null);

/** One session for the whole console, so the top bar and the page agree on who is signed in. */
export function SponsorSessionProvider({ children }: { children: ReactNode }) {
  return <SponsorSessionContext.Provider value={useSponsorSessionState()}>{children}</SponsorSessionContext.Provider>;
}

export function useSponsorSession(): SponsorSession {
  const value = useContext(SponsorSessionContext);
  if (!value) throw new Error("useSponsorSession needs a SponsorSessionProvider");
  return value;
}
