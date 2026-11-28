import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import type { PublicLedger } from "@/lib/research/contract";
import { buildPublicLedger } from "@/lib/research/ledger";
import type { LiveStatus } from "./DemoLive";
import { ArrowRight, ArrowUpRight } from "./Illustrations";
import { ChainAddresses, ProgramLink } from "./LiveBlocks";
import { type NavLink, NavMenu } from "./NavMenu";

/** Section links point at the home page, so they work from /developers too. */
const NAV_LINKS: readonly NavLink[] = [
  { href: "/#sponsors", label: "Sponsors" },
  { href: "/#participants", label: "Participants" },
  { href: "/#how", label: "How it works" },
  { href: "/developers", label: "Developers" },
  { href: "/docs", label: "Docs" },
  { href: "/#faq", label: "FAQ" },
];

type FootItem = { label: string; href: string };

const FOOT_COLS: { title: string; links: FootItem[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Sponsor console", href: "/research" },
      { label: "Earn USDC", href: "/join" },
      { label: "Public ledger", href: "/ledger" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Docs", href: "/docs" },
      { label: "Research API", href: "/developers" },
    ],
  },
  {
    title: "Network",
    links: [
      { label: "Devnet faucet", href: "https://faucet.solana.com" },
      { label: "Test USDC", href: "https://faucet.circle.com" },
      { label: "Solana Explorer", href: "https://explorer.solana.com/?cluster=devnet" },
    ],
  },
];

/** The public research ledger; on failure the blocks say so and keep polling (no stand-in figures). */
export async function readLedger(): Promise<{ ledger: PublicLedger | null; status: LiveStatus }> {
  try {
    return { ledger: await buildPublicLedger(), status: "ok" };
  } catch (err) {
    console.error("[landing] could not load the research ledger", err);
    return { ledger: null, status: "error" };
  }
}

/** A footer link: app routes and in-page anchors stay in the tab; other sites open a new one with an arrow. */
function FootLink({ label, href }: FootItem) {
  if (href.startsWith("http")) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className="pl-foot__link t-small">
        {label}
        <ArrowUpRight />
      </a>
    );
  }
  return (
    <Link href={href} className="pl-foot__link t-small">
      {label}
    </Link>
  );
}

export function SectionHead({ id, n, name, children }: { id: string; n: string; name: string; children: ReactNode }) {
  return (
    <div className="pl-head">
      <h2 id={id} className="t-title">
        <span className="pl-head__n">{n}</span>
        {name}
      </h2>
      <div className="pl-head__r">{children}</div>
    </div>
  );
}

/**
 * Announcement bar and top navigation, shared by every public page (home, /join, /ledger,
 * /developers, /docs). `current` marks the link of the page being shown.
 */
export function SiteHeader({ current }: { current?: string } = {}) {
  return (
    <>
      <Link href="/ledger" className="pl-announce">
        <span className="pl-livedot" aria-hidden />
        Live on Solana devnet. Watch rewards pay out
        <ArrowRight />
      </Link>

      <header className="pl-wrap pl-nav">
        <Link href="/" className="pl-logo" aria-label="Polliny home">
          <Logo />
        </Link>
        <nav className="pl-nav__links" aria-label="Site">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="t-nav"
              aria-current={link.href === current ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="pl-nav__end">
          {/* Two doors: participants (most visitors) earn, sponsors pay. Phones keep the earn door in the bar. */}
          <Link href="/join" className="pl-btn pl-btn--secondary pl-btn--sm">
            Earn USDC
          </Link>
          <Link href="/research" className="pl-btn pl-btn--primary pl-btn--sm">
            Launch a study
          </Link>
          <NavMenu links={NAV_LINKS} current={current} />
        </div>
      </header>
    </>
  );
}

/** `accounts={false}` drops the on-chain account strip on pages that already list the accounts. */
export function SiteFooter({ accounts = true }: { accounts?: boolean }) {
  return (
    <footer className="pl-wrap">
      <div className="pl-foot">
        <div className="pl-foot__brand">
          <span className="pl-logo">
            <Logo />
          </span>
          <p className="t-small muted">
            Customer research for on-chain businesses: wallet signals, AI voice interviews, USDC rewards.
          </p>
          <p className="pl-foot__status t-caption">
            <span className="pl-livedot" aria-hidden />
            Solana devnet · test USDC only
          </p>
        </div>
        <div className="pl-foot__links">
          {FOOT_COLS.map((col) => (
            <nav key={col.title} className="pl-foot__col" aria-label={col.title}>
              <h3 className="t-caption muted">{col.title}</h3>
              <ul>
                {col.links.map((l) => (
                  <li key={l.label}>
                    <FootLink {...l} />
                  </li>
                ))}
                {col.title === "Developers" && <ProgramLink />}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      {accounts && <ChainAddresses />}
      <div className="pl-foot__base">
        <p className="t-caption muted">© 2026 Polliny. Rewards pay for completed interviews, never for opinions.</p>
        <a href="#top" className="pl-foot__link pl-foot__top t-small">
          Back to top
          <svg
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M8 13V3M4 7l4-4 4 4" />
          </svg>
        </a>
      </div>
    </footer>
  );
}
