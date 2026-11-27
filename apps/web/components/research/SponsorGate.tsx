"use client";

import type { ReactNode } from "react";
import { ErrorNote } from "@/components/research/bits";
import { useSponsorSession } from "@/lib/client/researchSponsor";
import type { WalletState } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";

/** Renders children only once the connected wallet holds a sponsor session. */
export function SponsorGate({
  children,
}: {
  children: (ctx: { wallet: WalletState; signOut: () => Promise<void> }) => ReactNode;
}) {
  const s = useSponsorSession();
  const { wallet } = s;

  if (s.session === undefined) {
    return <p className="muted rs-gate">Checking your session…</p>;
  }

  if (!s.ready) {
    return (
      <div className="rs-card rs-gate">
        <p className="rs-eyebrow">Sponsor sign-in</p>
        <h2>Sign in with the wallet that funds your studies</h2>
        <p className="muted">
          Signing a message proves you control the wallet. It costs nothing and sends no transaction.
        </p>
        {!wallet.walletName ? (
          <p className="notice notice-error">
            No Solana wallet found. Install Phantom (or another Wallet Standard wallet) and reload.
          </p>
        ) : !wallet.address ? (
          <button type="button" className="btn" onClick={() => void wallet.connect()} disabled={wallet.connecting}>
            {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
          </button>
        ) : (
          <div className="rs-actions">
            <button type="button" className="btn" onClick={() => void s.signIn()} disabled={s.busy}>
              {s.busy ? "Waiting for signature…" : `Sign in as ${shortAddr(wallet.address)}`}
            </button>
            {s.session && s.session !== wallet.address ? (
              <span className="small muted">Signed in as a different wallet ({shortAddr(s.session)}).</span>
            ) : null}
          </div>
        )}
        <ErrorNote text={s.error} />
      </div>
    );
  }

  return (
    <>
      <div className="rs-account">
        <span className="small muted">
          Sponsor <span className="mono">{shortAddr(wallet.address ?? "")}</span>
        </span>
        <button type="button" className="btn btn-quiet btn-small" onClick={() => void s.signOut()}>
          Sign out
        </button>
      </div>
      {children({ wallet, signOut: s.signOut })}
    </>
  );
}
