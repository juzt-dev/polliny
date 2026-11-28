import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/app/(landing)/Site";
import { DocsNav } from "./DocsNav";
import "./docs.css";

export const metadata: Metadata = {
  title: { default: "Polliny docs", template: "%s · Polliny docs" },
  description:
    "How Polliny works: studies from on-chain signals, AI voice interviews, USDC rewards in a Solana escrow, and the API behind the sponsor console.",
};

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <div className="dc-app">
      {/* The same header as every public page, so the buttons do not change on the way into the docs. */}
      <SiteHeader current="/docs" />

      <div className="pl-wrap dc-frame">
        <DocsNav />
        <main className="dc-main">{children}</main>
      </div>

      <footer className="pl-wrap">
        <div className="pl-foot__base">
          <p className="t-caption muted">© 2026 Polliny. Rewards pay for completed interviews, never for opinions.</p>
          <p className="t-caption muted">
            <Link href="/">Home</Link> · <Link href="/research">Research console</Link>
          </p>
          <p className="pl-foot__net t-caption">
            <span className="pl-livedot" aria-hidden />
            Solana devnet. Test USDC only, no real money moves.
          </p>
        </div>
      </footer>
    </div>
  );
}
