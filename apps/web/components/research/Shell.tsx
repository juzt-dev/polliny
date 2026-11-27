import Link from "next/link";
import type { ReactNode } from "react";
import { ResearchProviders } from "@/components/research/Providers";
import { Logo, Tag } from "@/components/ui";

/** The Polliny lockup linking home (the landing). */
export function ResearchBrand() {
  return (
    <Link href="/" className="pl-logo" aria-label="Polliny home">
      <Logo />
    </Link>
  );
}

/**
 * Frame shared by the sponsor console and the participant portal: the design-system nav (logo,
 * optional links, network tag), the page in `main` and the footer row. Wallet context wraps the
 * page so any client component below can connect.
 */
export function ResearchShell({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  return (
    <div className="rs-app">
      <header className="pl-wrap pl-nav">
        <ResearchBrand />
        <nav className="rs-app__nav" aria-label="Research">
          {nav}
        </nav>
        <div className="pl-nav__end rs-app__end">
          <Tag>Rewards on Solana devnet</Tag>
        </div>
      </header>

      <ResearchProviders>
        <main className="rs-app__main">{children}</main>
      </ResearchProviders>

      <footer className="pl-wrap">
        <div className="pl-foot__base">
          <p className="t-caption muted">
            © 2026 Polliny. Behavioral data is read-only from the network shown on each study.
          </p>
          <p className="t-caption muted">
            <Link href="/research">Research console</Link> · <Link href="/demo">Affiliate demo (legacy)</Link>
          </p>
          <p className="pl-foot__net t-caption">
            <span className="pl-livedot" aria-hidden />
            Rewards in devnet test USDC. No real money moves.
          </p>
        </div>
      </footer>
    </div>
  );
}
