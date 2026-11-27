"use client";

import { useCallback, useEffect, useState } from "react";
import { researchApi, signText } from "@/lib/client/research";
import { useWallet } from "@/lib/client/wallet";
import { shopLoginMessage } from "@/lib/shopRules";

/**
 * Sponsor sign-in for the research console. It reuses the wallet login of the
 * shop dashboard (`/api/shop/session`, a signed message buys a 12 h cookie)
 * but does not need a Shopify shop row.
 */
export function useSponsorSession() {
  const wallet = useWallet();
  /** undefined while loading; the signed-in wallet or null. */
  const [session, setSession] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    researchApi<{ authority: string | null }>("GET", "/api/shop/session")
      .then((s) => setSession(s.authority))
      .catch(() => setSession(null));
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      // The address only updates on the next render, so connecting is its own step.
      const address = wallet.address;
      if (!address) throw new Error("Connect your wallet first");
      const message = shopLoginMessage(address, Math.floor(Date.now() / 1000));
      const signature = await signText(wallet.signMessage, message);
      const res = await researchApi<{ authority: string }>("POST", "/api/shop/session", {
        authority: address,
        message,
        signature,
      });
      setSession(res.authority);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }, [wallet]);

  const signOut = useCallback(async () => {
    await researchApi("DELETE", "/api/shop/session").catch(() => undefined);
    setSession(null);
  }, []);

  /** Signed in with the wallet that is connected right now. */
  const ready = Boolean(session) && session === wallet.address;
  return { session, ready, error, busy, signIn, signOut, wallet };
}
