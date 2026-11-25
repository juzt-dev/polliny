"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { ShopProvider, useShop } from "@/lib/client/shop";
import { WalletProvider, useWallet } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/connect", label: "Connect store" },
  { href: "/dashboard/products", label: "Products" },
  { href: "/dashboard/budget", label: "Budget" },
  { href: "/dashboard/commissions", label: "Commissions" },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <ShopProvider>
        <AccountBar />
        <DashNav />
        <main className="dash-main">
          <Gate>{children}</Gate>
        </main>
      </ShopProvider>
    </WalletProvider>
  );
}

function AccountBar() {
  const wallet = useWallet();
  const shop = useShop();
  if (!wallet.address) return null;
  return (
    <div className="wrap" style={{ display: "flex", justifyContent: "flex-end", gap: 12, paddingTop: 10 }}>
      <span className="small muted">
        Wallet <span className="mono">{shortAddr(wallet.address)}</span>
      </span>
      <button type="button" className="btn btn-quiet btn-small" onClick={() => shop.signOut()}>
        Sign out
      </button>
    </div>
  );
}

function DashNav() {
  const pathname = usePathname();
  const { refresh, view } = useShop();
  const signedIn = view !== null;
  // Re-read balances and orders on each tab switch; they change outside this page.
  useEffect(() => {
    if (signedIn) void refresh();
  }, [pathname, signedIn, refresh]);
  return (
    <nav className="dash-nav" aria-label="Dashboard">
      <div className="wrap">
        <ul>
          {NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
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
        <h1>Run your shop&apos;s affiliate program from one wallet</h1>
        <p className="lede">
          Your wallet owns the shop on Solana: it creates the vault, deposits and withdraws USDC, and
          sets the commission. Use Phantom on devnet (Settings, Developer settings, Testnet mode).
        </p>
        {wallet.walletName ? (
          <button
            type="button"
            className="btn"
            disabled={busy || wallet.connecting}
            onClick={() => act(wallet.connect)}
          >
            {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
          </button>
        ) : (
          <a className="btn" href="https://phantom.com/download" target="_blank" rel="noreferrer">
            Install Phantom
          </a>
        )}
      </>
    );
  } else if (shop.session === undefined) {
    content = <p className="muted">Checking your session…</p>;
  } else if (shop.session !== wallet.address) {
    content = (
      <>
        <h1>Sign in as {shortAddr(wallet.address)}</h1>
        <p className="lede">
          Sign a short message to prove you own this wallet. It costs nothing and sends no
          transaction. The session lasts 12 hours.
        </p>
        <button type="button" className="btn" disabled={busy} onClick={() => act(shop.signIn)}>
          {busy ? "Waiting for your wallet…" : "Sign in with wallet"}
        </button>
      </>
    );
  } else if (!shop.view) {
    content = shop.loadError ? (
      <>
        <p className="notice notice-error" role="alert">
          {shop.loadError}
        </p>
        <button type="button" className="btn btn-quiet" onClick={() => shop.refresh()}>
          Try again
        </button>
      </>
    ) : (
      <p className="muted">Loading your shop from devnet…</p>
    );
  } else {
    return <>{children}</>;
  }

  // Pages render nothing until the shop view is loaded, but stay mounted so
  // the route segment always renders (instant-navigation validation).
  return (
    <>
      <div className="wrap gate">
        {content}
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {children}
    </>
  );
}
