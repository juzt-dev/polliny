"use client";

import type { ReactNode } from "react";
import { ErrorNote } from "@/components/research/bits";
import { Button } from "@/components/ui";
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
    return <p className="t-body muted">Checking your session…</p>;
  }

  if (!s.ready) {
    return (
      <section className="pl-card rs-card" aria-labelledby="rs-signin">
        <p className="t-caption muted">Sponsor sign-in</p>
        <h2 id="rs-signin" className="t-heading">
          Sign in with the wallet that funds your studies
          <br />
          <span className="muted">Signing a message proves you control the wallet. It costs nothing and sends no transaction.</span>
        </h2>
        <p className="t-small muted">Use Phantom on devnet (Settings, Developer settings, Testnet mode).</p>
        <div className="pl-btns">
          {!wallet.walletName ? (
            <Button href="https://phantom.com/download" external>
              Install Phantom
            </Button>
          ) : !wallet.address ? (
            <Button onClick={() => void wallet.connect()} disabled={wallet.connecting}>
              {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
            </Button>
          ) : (
            <>
              <Button onClick={() => void s.signIn()} disabled={s.busy}>
                {s.busy ? "Waiting for your wallet…" : `Sign in as ${shortAddr(wallet.address)}`}
              </Button>
              {s.session && s.session !== wallet.address ? (
                <span className="t-small muted">Signed in as a different wallet ({shortAddr(s.session)}).</span>
              ) : null}
            </>
          )}
        </div>
        <ErrorNote text={s.error} />
      </section>
    );
  }

  return (
    <>
      <div className="rs-account">
        <span className="t-small muted">
          Sponsor <span className="mono">{shortAddr(wallet.address ?? "")}</span>
        </span>
        <Button variant="secondary" size="xs" onClick={() => void s.signOut()}>
          Sign out
        </Button>
      </div>
      {children({ wallet, signOut: s.signOut })}
    </>
  );
}
