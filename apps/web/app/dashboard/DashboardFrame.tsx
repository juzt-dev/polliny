"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Addr } from "@/components/Addr";
import { Button, Logo, Tag } from "@/components/ui";
import { useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";
import "./dashboard.css";

const TABS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/connect", label: "Connect store" },
  { href: "/dashboard/products", label: "Products" },
  { href: "/dashboard/budget", label: "Budget" },
  { href: "/dashboard/commissions", label: "Commissions" },
] as const;

/**
 * The dashboard's page frame: nav with the tabs and account, the page in `main`, and the footer
 * with the shop's chain addresses. Presentational; it reads the wallet and shop from context, so
 * the live shell and the development preview render the same frame.
 */
export function DashboardFrame({ children, active }: { children: ReactNode; active?: string }) {
  const wallet = useWallet();
  const shop = useShop();
  const view = shop.view;

  return (
    <div className="pl pl-app">
      <header className="pl-wrap pl-nav">
        <Link href="/demo" className="pl-logo" aria-label="Polliny home">
          <Logo />
        </Link>
        <nav className="pl-app__tabs" aria-label="Dashboard">
          {TABS.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="t-nav"
              aria-current={active === tab.href ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <div className="pl-nav__end pl-app__end">
          <Tag>Solana devnet</Tag>
          <Button variant="secondary" size="sm" href="/demo">
            Live demo shop
          </Button>
          {wallet.address && (
            <div className="pl-app__account">
              <span className="t-small muted">
                Wallet <span className="mono">{shortAddr(wallet.address)}</span>
              </span>
              <Button variant="secondary" size="xs" onClick={() => shop.signOut()}>
                Sign out
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="pl-app__main">{children}</main>

      <footer className="pl-wrap">
        <div className="pl-foot__base">
          <p className="t-caption muted">© 2026 Polliny. Affiliate links: the recommender may earn a commission.</p>
          {view && (
            <div className="pl-foot__chain t-caption muted">
              <span>
                Shop account <Addr address={view.shopPda} />
              </span>
              <span>
                Vault <Addr address={view.vaultPda} />
              </span>
              <span>
                Program <Addr address={view.programId} />
              </span>
            </div>
          )}
          <p className="pl-foot__net t-caption">
            <span className="pl-livedot" aria-hidden />
            Solana devnet. Test USDC only, no real money moves.
          </p>
        </div>
      </footer>
    </div>
  );
}
