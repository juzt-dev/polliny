import type { Metadata } from "next";
import Link from "next/link";
import { type NavLink, NavMenu } from "@/app/(landing)/NavMenu";
import { Logo } from "@/components/ui";
import { DocsNav } from "./DocsNav";
import "./docs.css";

export const metadata: Metadata = {
  title: { default: "Polliny docs", template: "%s · Polliny docs" },
  description:
    "How Polliny works: studies from on-chain signals, AI voice interviews, USDC rewards in a Solana escrow, and the API behind the sponsor console.",
};

/** The landing's section links, absolute so they work from /docs; Docs is the current page. */
const SITE_LINKS: readonly NavLink[] = [
  { href: "/#sides", label: "Sponsors" },
  { href: "/#how", label: "How it works" },
  { href: "/#developers", label: "Developers" },
  { href: "/docs", label: "Docs" },
  { href: "/#faq", label: "FAQ" },
];

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <div className="dc-app">
      <header className="pl-wrap pl-nav">
        <Link href="/" className="pl-logo" aria-label="Polliny home">
          <Logo />
        </Link>
        <nav className="pl-nav__links" aria-label="Site">
          {SITE_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="t-nav"
              aria-current={link.href === "/docs" ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="pl-nav__end">
          <Link href="/research" className="t-nav">
            Sponsor console
          </Link>
          <Link href="/research" className="pl-btn pl-btn--primary pl-btn--sm">
            Start a study
          </Link>
          <NavMenu links={SITE_LINKS} />
        </div>
      </header>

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
