"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { IconExternal } from "@/components/console/icons";
import { ErrorNote, Skel } from "@/components/console/parts";
import { Button, Logo, Mark } from "@/components/ui";
import { setOffNetwork, useOffNetwork } from "@/lib/client/network";
import { SponsorSessionProvider, useSponsorSession } from "@/lib/client/researchSponsor";
import { WalletFixtureProvider, WalletProvider } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";

/**
 * Console pages stay in the tab. The public pages (ledger, API, docs) have the site header,
 * not the console's, so they open in a new tab and the sponsor never drops out of the console.
 */
const NAV = [
  { key: "studies", href: "/research", label: "Studies", outside: false },
  { key: "funds", href: "/research/funds", label: "Funds", outside: false },
  { key: "ledger", href: "/ledger", label: "Public ledger", outside: true },
  { key: "api", href: "/developers", label: "API", outside: true },
  { key: "docs", href: "/docs", label: "Docs", outside: true },
] as const;

type NavKey = (typeof NAV)[number]["key"];

function NavItem({
  item,
  className,
  current,
  onNavigate,
}: {
  item: (typeof NAV)[number];
  className: string;
  current: boolean;
  onNavigate?: () => void;
}) {
  if (item.outside) {
    return (
      <a href={item.href} target="_blank" rel="noopener" className={`${className} cv-out`} onClick={onNavigate}>
        {item.label}
        <IconExternal />
        <span className="cv-sr"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={item.href} className={className} aria-current={current ? "page" : undefined} onClick={onNavigate}>
      {item.label}
    </Link>
  );
}

function activeKey(pathname: string): NavKey | null {
  if (pathname.startsWith("/research/funds")) return "funds";
  if (pathname.startsWith("/research")) return "studies";
  return null;
}

/** The legal footer shows on top-level pages only (Studies, Funds, Sign in), not inside a study or the wizard. */
function showsFooter(pathname: string): boolean {
  return pathname === "/research" || pathname === "/research/funds";
}

/**
 * Frame for every /research page: wallet and sponsor session, the top bar, and the sign-in screen
 * until the connected wallet holds a sponsor session. Pages below render only when signed in.
 */
export function ConsoleShell({ children }: { children: ReactNode }) {
  const body = (
    <SponsorSessionProvider>
      <div className="cv">
        <ConsoleFrame>{children}</ConsoleFrame>
      </div>
    </SponsorSessionProvider>
  );
  // Development only: a fixed wallet so the console can be checked in a browser without an extension.
  // The session still comes from a real signed login for that address.
  const fixture =
    process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_CONSOLE_FIXTURE_WALLET : undefined;
  if (fixture) return <WalletFixtureProvider address={fixture}>{body}</WalletFixtureProvider>;
  return <WalletProvider>{body}</WalletProvider>;
}

function ConsoleFrame({ children }: { children: ReactNode }) {
  const s = useSponsorSession();
  const pathname = usePathname();

  if (s.session === undefined) {
    return (
      <>
        <TopBar signedIn={false} pending />
        <main className="cv-main" aria-busy="true">
          <div className="cv-wrap cv-stack cv-stack--16">
            <span className="cv-sr">Checking your session…</span>
            <Skel size="num" width={200} />
            <Skel size="lg" />
            <Skel size="lg" />
          </div>
        </main>
      </>
    );
  }

  if (!s.ready) {
    return (
      <>
        <TopBar signedIn={false} />
        <main className="cv-main cv-main--auth">
          <div className="cv-wrap">
            <SignIn />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <TopBar signedIn />
      <NetBar walletName={s.wallet.walletName ?? "Your wallet"} />
      {children}
      {showsFooter(pathname) ? <Footer /> : null}
    </>
  );
}

/**
 * Shown after a transaction failed in a way that points at the wallet's network.
 * Reading still works; it goes away after the next transaction lands, or on Dismiss.
 */
function NetBar({ walletName }: { walletName: string }) {
  const off = useOffNetwork();
  const [help, setHelp] = useState(false);
  if (!off) return null;
  return (
    <div className="cv-netbar" role="alert">
      <div className="cv-wrap">
        <div className="cv-stack cv-stack--4">
          <p>
            <b>{walletName} may be on the wrong network.</b>{" "}
            <span className="muted">
              Your last transaction did not reach Solana devnet. You can read your studies; switch to Devnet before you
              sign again.
            </span>
          </p>
          {help ? (
            <p className="muted" id="nb-help">
              {walletName === "Phantom"
                ? "In Phantom, open Settings, then Developer settings, turn on Testnet mode and pick Solana Devnet."
                : `In ${walletName}, choose Solana Devnet in its network settings.`}
            </p>
          ) : null}
        </div>
        <div className="cv-row">
          <button
            type="button"
            className="cv-quiet"
            aria-expanded={help}
            aria-controls={help ? "nb-help" : undefined}
            onClick={() => setHelp((h) => !h)}
          >
            How to switch
          </button>
          <button type="button" className="cv-quiet" onClick={() => setOffNetwork(false)}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}

/** `pending`: the session is still being checked, so the bar shows only the lockup. */
function TopBar({ signedIn, pending = false }: { signedIn: boolean; pending?: boolean }) {
  const pathname = usePathname();
  const active = activeKey(pathname);
  return (
    <header className="cv-top">
      <div className="cv-wrap cv-nav">
        <Link href={signedIn ? "/research" : "/"} className="pl-logo" aria-label={signedIn ? "Polliny, your studies" : "Polliny home"}>
          <Logo />
        </Link>
        {signedIn ? (
          <>
            <nav className="cv-nav__links" aria-label="Console">
              {NAV.map((n) => (
                <NavItem key={n.key} item={n} className="t-nav" current={active === n.key} />
              ))}
            </nav>
            <div className="cv-nav__end">
              <span className="cv-net" title="Rewards are test USDC on Solana devnet. Wallet behavior is read from mainnet.">
                Test mode · devnet
              </span>
              <AccountMenu active={active} />
            </div>
          </>
        ) : pending ? null : (
          <div className="cv-nav__end">
            <span className="cv-net" title="Studies run on Solana devnet with test USDC.">
              Test mode · devnet
            </span>
            <Link href="/" className="cv-quiet">
              Back to home
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}

function AccountMenu({ active }: { active: NavKey | null }) {
  const s = useSponsorSession();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const address = s.session ?? "";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="cv-account" ref={box}>
      <button
        type="button"
        className="cv-wallet"
        aria-label={`Signed in as ${shortAddr(address)}. Account menu`}
        aria-expanded={open}
        aria-controls="cv-account-menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="cv-orb" />
        <span className="mono">{shortAddr(address)}</span>
      </button>
      {open ? (
        <div className="cv-menu" id="cv-account-menu">
          <nav className="cv-menu__nav" aria-label="Console">
            {NAV.map((n) => (
              <NavItem
                key={n.key}
                item={n}
                className="cv-menu__item"
                current={active === n.key}
                onNavigate={() => setOpen(false)}
              />
            ))}
          </nav>
          <p className="cv-menu__who">
            Signed in as <span className="mono">{shortAddr(address)}</span>
          </p>
          <button type="button" className="cv-menu__item" onClick={() => void s.signOut()}>
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SignIn() {
  const s = useSponsorSession();
  const { wallet } = s;
  const otherSession = s.session && wallet.address && s.session !== wallet.address ? s.session : null;

  let action: ReactNode;
  let note: string;
  if (!wallet.walletName) {
    action = (
      <Button href="https://phantom.com/download" external className="cv-btn-block">
        Install Phantom
      </Button>
    );
    note = "No Solana wallet in this browser yet.";
  } else if (!wallet.address) {
    action = (
      <Button onClick={() => void wallet.connect()} disabled={wallet.connecting} className="cv-btn-block">
        {wallet.connecting ? `Opening ${wallet.walletName}…` : `Connect ${wallet.walletName}`}
      </Button>
    );
    note = "Then sign a message. It’s free.";
  } else {
    action = (
      <Button onClick={() => void s.signIn()} disabled={s.busy} className="cv-btn-block">
        {s.busy ? `Waiting for ${wallet.walletName}…` : "Sign in"}
      </Button>
    );
    note = otherSession ? `Last signed in as ${shortAddr(otherSession)}.` : "Free. Nothing is sent on chain.";
  }

  return (
    <div className="cv-auth">
      <section className="cv-card cv-auth__card" aria-labelledby="si-t">
        <div className="cv-auth__head">
          <Mark size={40} />
          <h1 id="si-t" className="t-heading">
            Sign in to Polliny
          </h1>
          <p className="cv-p muted">Use the wallet that funds your studies.</p>
        </div>
        {wallet.address ? (
          // Which wallet is about to sign, so the button can just say "Sign in".
          <div className="cv-auth__who">
            <span className="cv-orb" aria-hidden="true" />
            <span className="mono">{shortAddr(wallet.address)}</span>
            <span className="cv-p muted">{wallet.walletName}</span>
          </div>
        ) : null}
        <div className="cv-stack cv-stack--12">
          {action}
          <p className="cv-auth__note">{note}</p>
        </div>
        <ErrorNote text={s.error} />
        <ol className="cv-auth__how" aria-label="How a study works">
          <li>Pick wallets that stopped using your app</li>
          <li>An AI interviewer talks to each one</li>
          <li>Pay test USDC only for finished interviews</li>
        </ol>
      </section>
      <p className="cv-p muted cv-center">
        Here to take part in a study?{" "}
        <Link href="/join" className="cv-a">
          Earn USDC
        </Link>
      </p>
    </div>
  );
}

function Footer() {
  return (
    <footer className="cv-foot">
      <div className="cv-wrap">
        <p>© 2026 Polliny. Rewards are test USDC on Solana devnet; no real money moves.</p>
        <p>Wallet behavior is read from mainnet, read-only.</p>
      </div>
    </footer>
  );
}
