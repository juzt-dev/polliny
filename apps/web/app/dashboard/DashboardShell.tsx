"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { ShopProvider, useShop } from "@/lib/client/shop";
import { WalletProvider, useWallet } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";
import { DashboardFrame } from "./DashboardFrame";

/** The live dashboard: wallet and shop providers, the frame, and the sign-in gate around the page. */
export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <ShopProvider>
        <ShellBody>{children}</ShellBody>
      </ShopProvider>
    </WalletProvider>
  );
}

function ShellBody({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { refresh, view } = useShop();
  const signedIn = view !== null;
  // Re-read balances and orders on each tab switch; they change outside this page.
  useEffect(() => {
    if (signedIn) void refresh();
  }, [pathname, signedIn, refresh]);
  return (
    <DashboardFrame active={pathname}>
      <Gate>{children}</Gate>
    </DashboardFrame>
  );
}

/** Wallet connected → signed in as that wallet → shop view loaded; otherwise the next step. */
function Gate({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const shop = useShop();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  let content: ReactNode;
  if (!wallet.address) {
    content = (
      <>
        <h1 className="t-display">
          Run your shop&apos;s affiliate program from one wallet
          <br />
          <span className="muted">
            Your wallet owns the shop on Solana: it creates the vault, deposits and withdraws USDC, and
            sets the commission.
          </span>
        </h1>
        <p className="pl-app__gate-note t-body muted">
          Use Phantom on devnet (Settings, Developer settings, Testnet mode).
        </p>
        <div className="pl-btns">
          {wallet.walletName ? (
            <Button disabled={busy || wallet.connecting} onClick={() => act(wallet.connect)}>
              {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
            </Button>
          ) : (
            <Button href="https://phantom.com/download" external>
              Install Phantom
            </Button>
          )}
        </div>
      </>
    );
  } else if (shop.session === undefined) {
    content = <p className="t-body muted">Checking your session…</p>;
  } else if (shop.session !== wallet.address) {
    content = (
      <>
        <h1 className="t-display">
          Sign in as {shortAddr(wallet.address)}
          <br />
          <span className="muted">Sign a short message to prove you own this wallet.</span>
        </h1>
        <p className="pl-app__gate-note t-body muted">
          It costs nothing and sends no transaction. The session lasts 12 hours.
        </p>
        <div className="pl-btns">
          <Button disabled={busy} onClick={() => act(shop.signIn)}>
            {busy ? "Waiting for your wallet…" : "Sign in with wallet"}
          </Button>
        </div>
      </>
    );
  } else if (!shop.view) {
    content = shop.loadError ? (
      <>
        <p className="pl-notice pl-notice--error" role="alert">
          {shop.loadError}
        </p>
        <div className="pl-btns">
          <Button variant="secondary" onClick={() => shop.refresh()}>
            Try again
          </Button>
        </div>
      </>
    ) : (
      <p className="t-body muted">Loading your shop from devnet…</p>
    );
  } else {
    return <>{children}</>;
  }

  // Pages render nothing until the shop view is loaded, but stay mounted so
  // the route segment always renders (instant-navigation validation).
  return (
    <>
      <section className="pl-wrap pl-app__gate">
        {content}
        {error && (
          <p className="pl-notice pl-notice--error" role="alert">
            {error}
          </p>
        )}
      </section>
      {children}
    </>
  );
}
