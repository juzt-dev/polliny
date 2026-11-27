import Link from "next/link";
import type { ReactNode } from "react";
import { ResearchProviders } from "@/components/research/Providers";

/** Brand link for the research product (the legacy Brand links to /demo). */
export function ResearchBrand() {
  return (
    <Link href="/" className="brand" aria-label="Polliny home">
      <span className="brand-dot rs-brand-dot" aria-hidden />
      polliny
    </Link>
  );
}

/** Top bar + wallet context + footer shared by the sponsor and participant pages. */
export function ResearchShell({
  children,
  nav,
}: {
  children: ReactNode;
  nav?: ReactNode;
}) {
  return (
    <div className="rs">
      <header className="topbar rs-topbar">
        <div className="wrap">
          <ResearchBrand />
          <nav className="topbar-links" aria-label="Site">
            <span className="rs-net-tag">Rewards: Solana devnet</span>
            {nav}
          </nav>
        </div>
      </header>
      <ResearchProviders>{children}</ResearchProviders>
      <footer className="footer rs-footer">
        <div className="wrap">
          <p>
            Behavioral data is read-only from the network shown on each study. Rewards are paid in
            devnet test USDC; no real money moves.
          </p>
          <p>
            <Link href="/research">Research console</Link> ·{" "}
            <Link href="/demo">Affiliate demo (legacy)</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
