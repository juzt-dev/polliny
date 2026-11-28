/* eslint-disable @next/next/no-img-element -- a decorative, grayscale backdrop behind the product shot */
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { PublicLedger } from "@/lib/research/contract";
import { buildPublicLedger } from "@/lib/research/ledger";
import { Developers } from "./AgentPanel";
import { LiveProvider, type LiveStatus } from "./DemoLive";
import { Logo } from "@/components/ui";
import {
  ArrowRight,
  ArrowUpRight,
  IlBudget,
  IlHold,
  IlLink,
  IlLock,
  IlNoKeys,
  IlRealSales,
  IlRelease,
} from "./Illustrations";
import { ChainAddresses, HeroPanel, Ledger, ProgramLink, VaultWell } from "./LiveBlocks";
import { ClaudeLogo, ElevenLabsLogo, SolanaLogo, UsdcLogo } from "./Logos";
import { type NavLink, NavMenu } from "./NavMenu";
import "./landing.css";

const NAV_LINKS: readonly NavLink[] = [
  { href: "#sides", label: "Sponsors" },
  { href: "#sides", label: "Participants" },
  { href: "#how", label: "How it works" },
  { href: "#developers", label: "Developers" },
  { href: "/docs", label: "Docs" },
  { href: "#faq", label: "FAQ" },
];

export const metadata: Metadata = {
  title: "Polliny — on-chain customer research",
  description:
    "Don't just track wallets. Understand the people behind them: behavioral signals on Solana, AI voice interviews and USDC rewards in escrow.",
};

export default function HomePage() {
  return (
    <Suspense fallback={<Landing ledger={null} status="loading" />}>
      <LiveLanding />
    </Suspense>
  );
}

async function LiveLanding() {
  await connection();
  const { ledger, status } = await readLedger();
  return <Landing ledger={ledger} status={status} />;
}

/** The public research ledger; on failure the blocks say so and keep polling (no stand-in figures). */
async function readLedger(): Promise<{ ledger: PublicLedger | null; status: LiveStatus }> {
  try {
    return { ledger: await buildPublicLedger(), status: "ok" };
  } catch (err) {
    console.error("[landing] could not load the research ledger", err);
    return { ledger: null, status: "error" };
  }
}

const FLOW = [
  "Detect a behavioral signal",
  "Investigate the cohort",
  "Approve and fund the study",
  "Verify the participant’s wallet",
  "Voice interview",
  "Reward and understand",
];

/** A participant session, step by step, as the API sees it. */
const CALLS = [
  { tool: "verify", out: "Wallet signed, eligible", tone: "" },
  { tool: "interview", out: "6 min voice call", tone: "" },
  { tool: "sync", out: "Completion criteria met", tone: "" },
  { tool: "claim", out: "+5.00 USDC", tone: "pollen-text num" },
];

const STEPS = [
  {
    title: "Detect and investigate",
    body: "Polliny scans a wallet cohort’s mainnet history and drafts a study: who to ask, what to ask, what it pays.",
    Figure: IlLink,
  },
  {
    title: "Approve and fund",
    body: "The sponsor edits the draft and deposits USDC in its vault. A study goes live only when every slot is covered.",
    Figure: IlLock,
  },
  {
    title: "Verify and interview",
    body: "A participant signs with the wallet, qualifies from its own history and talks to an ElevenLabs voice agent.",
    Figure: IlHold,
  },
  {
    title: "Reward and understand",
    body: "A completed interview releases the exact reward on chain. Claude turns transcripts into quoted findings.",
    Figure: IlRelease,
  },
];

const COMPARE = [
  { label: "Who you talk to", old: "Panel members who say they use you", polliny: "Wallets whose history shows it" },
  { label: "Time to first interview", old: "Weeks of recruiting and scheduling", polliny: "As soon as the study is funded" },
  { label: "Proof the reward exists", old: "You trust the research agency", polliny: "USDC in a vault anyone can check" },
  { label: "Interviews", old: "Booked calls with a moderator", polliny: "An AI voice interview, any time" },
  { label: "Findings", old: "Notes someone summarised", polliny: "Themes with quotes checked against transcripts" },
];

const WHYS = [
  {
    title: "A budget anyone can check",
    body: "The sponsor’s USDC sits in a program vault. Participants can see a study is funded before they start.",
    Figure: IlBudget,
  },
  {
    title: "Paid for completed interviews",
    body: "Rewards follow objective checks: the call ended normally, ran long enough, had enough answers. Never what was said.",
    Figure: IlRealSales,
  },
  {
    title: "Paid out by the program",
    body: "The verifier can only send a study’s fixed reward to the verified wallet, once. Claude and ElevenLabs never touch funds.",
    Figure: IlNoKeys,
  },
];

const FAQ = [
  {
    q: "Is this real money?",
    a: "Not yet. Rewards settle on Solana devnet in test USDC. Wallet behavior is read from Solana mainnet, read-only.",
  },
  {
    q: "Who decides that an interview counts?",
    a: "Polliny’s verifier, against criteria published before you start: the voice call ended normally, lasted the minimum time and had the minimum number of your answers. What you say never changes the reward.",
  },
  {
    q: "Does the participant pay the platform fee?",
    a: "No. The participant receives exactly the advertised reward. The 2% platform fee is paid by the sponsor on top and shown separately.",
  },
  {
    q: "What data does Polliny keep?",
    a: "With your consent, the interview transcript and your wallet address. No audio is stored and wallet addresses are not sent to Claude. Only the wallet and the amount go on chain.",
  },
  {
    q: "Is it trustless?",
    a: "No. A backend verifier key decides completion. On chain, that key can only pay a study’s fixed reward from the sponsor’s vault to the verified wallet, once per wallet per study.",
  },
  {
    q: "Where does the escrow program come from?",
    a: "Polliny first built it for an earlier pilot and reuses it unchanged: one USDC vault per sponsor, a lock when an interview is verified, a release to the participant.",
  },
];

type FootItem = { label: string; href: string };

const FOOT_COLS: { title: string; links: FootItem[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Sponsor console", href: "/research" },
      { label: "Live rewards", href: "#ledger" },
      { label: "How it works", href: "#how" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Docs", href: "/docs" },
      { label: "Research API", href: "#developers" },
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

/** A footer link: app routes go through Link, other sites open in a new tab with an arrow. */
function FootLink({ label, href }: FootItem) {
  if (href.startsWith("/")) {
    return (
      <Link href={href} className="pl-foot__link t-small">
        {label}
      </Link>
    );
  }
  if (href.startsWith("http")) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className="pl-foot__link t-small">
        {label}
        <ArrowUpRight />
      </a>
    );
  }
  return (
    <a href={href} className="pl-foot__link t-small">
      {label}
    </a>
  );
}

function SectionHead({ id, n, name, children }: { id: string; n: string; name: string; children: React.ReactNode }) {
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

function Landing({ ledger, status }: { ledger: PublicLedger | null; status: LiveStatus }) {
  return (
    <LiveProvider initial={ledger} status={status}>
      <div className="pl">
        <a href="#ledger" className="pl-announce">
          <span className="pl-livedot" aria-hidden />
          Live on Solana devnet. Watch rewards pay out
          <ArrowRight />
        </a>

        <header className="pl-wrap pl-nav">
          <Link href="/" className="pl-logo" aria-label="Polliny home">
            <Logo />
          </Link>
          <nav className="pl-nav__links" aria-label="Site">
            {NAV_LINKS.map((link) =>
              link.href.startsWith("/") ? (
                <Link key={link.label} href={link.href} className="t-nav">
                  {link.label}
                </Link>
              ) : (
                <a key={link.label} href={link.href} className="t-nav">
                  {link.label}
                </a>
              ),
            )}
          </nav>
          <div className="pl-nav__end">
            <Link href="/research" className="t-nav">
              Sponsor console
            </Link>
            <Link href="/research" className="pl-btn pl-btn--primary pl-btn--sm">
              Start a study
            </Link>
            <NavMenu links={NAV_LINKS} />
          </div>
        </header>

        <main id="top">
          <section className="pl-wrap pl-hero" aria-labelledby="hero-title">
            <h1 id="hero-title" className="t-display">
              Don’t just track wallets.
              <br />
              <span className="muted">Understand the people behind them.</span>
            </h1>
            <div className="pl-btns">
              <Link href="/research" className="pl-btn pl-btn--primary">
                Start a study
              </Link>
              <a href="#how" className="pl-btn pl-btn--secondary">
                See how it works
              </a>
            </div>
            <div className="pl-hero__grid">
              <div className="pl-shot pl-shot--hero">
                <img src="/landing/1fb66be68e0cf057f6aac34eed052f08.jpg" alt="" />
                <HeroPanel />
              </div>
              <div className="pl-hero__side">
                <h2 className="t-heading">
                  Blockchain knows what users do. AI discovers why.{" "}
                  <span className="muted">Polliny rewards them for sharing their experience.</span>
                </h2>
                <div className="pl-hero__flow">
                  <span className="t-small muted">The research loop</span>
                  <ol>
                    {FLOW.map((t) => (
                      <li key={t} className="t-body">
                        {t}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </section>

          <section className="pl-wrap" aria-label="Built on">
            <div className="pl-logos">
              <p className="t-small muted">
                Rewards settle in USDC on Solana.
                <br />
                Interviews by ElevenLabs, findings by Claude.
              </p>
              <a className="pl-logos__cell" href="https://solana.com" target="_blank" rel="noreferrer">
                <SolanaLogo className="pl-partner pl-partner--solana" />
              </a>
              <a className="pl-logos__cell" href="https://www.circle.com/usdc" target="_blank" rel="noreferrer">
                <UsdcLogo className="pl-partner pl-partner--usdc" />
              </a>
              <a className="pl-logos__cell" href="https://elevenlabs.io" target="_blank" rel="noreferrer">
                <ElevenLabsLogo className="pl-partner pl-partner--elevenlabs" />
              </a>
              <a className="pl-logos__cell" href="https://claude.ai" target="_blank" rel="noreferrer">
                <ClaudeLogo className="pl-partner pl-partner--claude" />
              </a>
            </div>
          </section>

          <section id="sides" className="pl-wrap" aria-labelledby="sides-title">
            <div className="pl-sec">
              <SectionHead id="sides-title" n="01" name="Sponsors and participants">
                <p className="t-title">
                  One escrow, two sides
                  <br />
                  <span className="muted">Sponsors fund the questions. Participants are paid for answers.</span>
                </p>
                <p className="t-lead pl-lead">
                  A sponsor turns an on-chain signal into a study and funds a USDC vault. Eligible wallets take a
                  short voice interview and receive a fixed reward once it is verified complete.
                </p>
              </SectionHead>
              <div className="pl-body pl-sides">
                <article className="pl-card pl-side">
                  <div className="pl-side__head">
                    <span className="t-small muted">For sponsors</span>
                    <h3 className="t-heading">Ask the wallets that went quiet why</h3>
                    <p className="t-body muted">
                      Bring a wallet cohort, get a study proposal, fund the rewards. Pay only for completed interviews.
                    </p>
                  </div>
                  <VaultWell />
                  <Link href="/research" className="t-body pl-tlink">
                    Open the sponsor console <ArrowRight />
                  </Link>
                </article>
                <article className="pl-card pl-side">
                  <div className="pl-side__head">
                    <span className="t-small muted">For participants</span>
                    <h3 className="t-heading">Earn USDC for a few minutes of honest feedback</h3>
                    <p className="t-body muted">
                      Sign with your wallet, qualify from your own on-chain history, talk, get paid. No account.
                    </p>
                  </div>
                  <div className="pl-well">
                    <div className="pl-well__top">
                      <span className="t-small muted">Example participant session</span>
                      <span className="t-caption muted">API</span>
                    </div>
                    <ul className="pl-rows" aria-label="An example participant session">
                      {CALLS.map((c) => (
                        <li key={c.tool}>
                          <span className="t-code-small pollen-text">{c.tool}</span>
                          <span className={`t-small ${c.tone || "muted"}`}>{c.out}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <a href="#faq" className="t-body pl-tlink">
                    What participants share <ArrowRight />
                  </a>
                </article>
              </div>
            </div>
          </section>

          <section id="ledger" className="pl-wrap" aria-labelledby="ledger-title">
            <div className="pl-sec">
              <SectionHead id="ledger-title" n="02" name="Live rewards">
                <p className="t-title">
                  Watch rewards pay out
                  <br />
                  <span className="muted">straight from the chain</span>
                </p>
                <p className="t-lead pl-lead">
                  The featured study’s reward vault, read from devnet every 5 seconds. Every paid reward links to its
                  transaction on Solana Explorer.
                </p>
              </SectionHead>
              <Ledger />
            </div>
          </section>

          <section id="how" aria-labelledby="how-title">
            <div className="pl-wrap">
              <div className="pl-sec" style={{ paddingBottom: 0 }}>
                <SectionHead id="how-title" n="03" name="How it works">
                  <p className="t-title">
                    From a signal to a finding
                    <br />
                    <span className="muted">in one funded loop</span>
                  </p>
                </SectionHead>
              </div>
            </div>
            <div className="pl-band-wrap">
              <div className="pl-wrap">
                <ol className="pl-band">
                  {STEPS.map(({ title, body, Figure }, i) => (
                    <li key={title} className="pl-cell">
                      <div className="pl-cell__text">
                        <span className="t-small num pollen-text">{String(i + 1).padStart(2, "0")}</span>
                        <h3 className="t-subheading">{title}</h3>
                        <p className="t-body muted">{body}</p>
                      </div>
                      <div className="pl-cell__fig">
                        <Figure />
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>

          <section className="pl-wrap" aria-labelledby="diff-title">
            <div className="pl-sec" style={{ borderTop: 0 }}>
              <SectionHead id="diff-title" n="04" name="Why it is different">
                <p className="t-title">
                  Customer research
                  <br />
                  <span className="muted">with proof on both sides</span>
                </p>
              </SectionHead>
              <div className="pl-body pl-compare">
                <table>
                  <colgroup>
                    <col className="pl-compare__col-label" />
                    <col />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className="pl-compare__corner t-caption muted">
                        Compared on
                      </th>
                      <th scope="col" className="pl-compare__old">
                        <span className="t-small muted">Classic user research</span>
                      </th>
                      <th scope="col" className="pl-compare__us">
                        <span className="pl-logo pl-logo--sm" role="img" aria-label="Polliny">
                          <Logo />
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARE.map((r) => (
                      <tr key={r.label}>
                        <th scope="row" className="t-small">
                          {r.label}
                        </th>
                        <td className="pl-compare__old t-body muted">
                          <span className="pl-compare__cell">
                            <span className="pl-compare__chip pl-compare__chip--no">
                              <svg viewBox="0 0 16 16" aria-label="No">
                                <path d="M5 5l6 6M11 5l-6 6" />
                              </svg>
                            </span>
                            {r.old}
                          </span>
                        </td>
                        <td className="pl-compare__us t-body">
                          <span className="pl-compare__cell">
                            <span className="pl-compare__chip pl-compare__chip--yes">
                              <svg viewBox="0 0 16 16" aria-label="Yes">
                                <path d="M4 8.5l2.6 2.5L12 5.5" />
                              </svg>
                            </span>
                            {r.polliny}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <Developers />

          <section className="pl-wrap" aria-labelledby="why-title">
            <div className="pl-sec">
              <SectionHead id="why-title" n="06" name="Why on chain">
                <p className="t-title">
                  The rewards are where
                  <br />
                  <span className="muted">everyone can see them</span>
                </p>
                <p className="t-lead pl-lead">
                  Sponsors prove the rewards exist before anyone talks. Participants qualify by what their wallet did,
                  not by what a form says. Each wallet is paid once per study.
                </p>
              </SectionHead>
              <div className="pl-body pl-whys">
                {WHYS.map(({ title, body, Figure }) => (
                  <div key={title} className="pl-why">
                    <div className="pl-card pl-why__fig">
                      <Figure />
                    </div>
                    <h3 className="t-subheading">{title}</h3>
                    <p className="t-body muted">{body}</p>
                    <a href="#faq" className="t-body pl-tlink">
                      Learn more <ArrowRight />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="faq" className="pl-wrap" aria-labelledby="faq-title">
            <div className="pl-sec">
              <div className="pl-head">
                <h2 id="faq-title" className="t-title">
                  <span className="pl-head__n">07</span>Questions
                </h2>
                <div className="pl-faq">
                  {FAQ.map((f, i) => (
                    <details key={f.q}>
                      <summary>
                        <span className="pl-faq__n t-caption num muted">{String(i + 1).padStart(2, "0")}</span>
                        <span className="t-body" style={{ flexGrow: 1 }}>
                          {f.q}
                        </span>
                        <svg className="pl-faq__plus" viewBox="0 0 14 14" aria-hidden>
                          <path d="M7 1v12M1 7h12" />
                        </svg>
                      </summary>
                      <p className="t-body muted">{f.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="pl-wrap pl-close" aria-labelledby="close-title">
            <div className="pl-sec">
              <h2 id="close-title" className="t-display">
                Ask the people behind the wallets
                <br />
                <span className="muted">Turn an on-chain signal into a funded study in minutes.</span>
              </h2>
              <div className="pl-btns">
                <Link href="/research" className="pl-btn pl-btn--primary">
                  Start a study
                </Link>
                <a href="#ledger" className="pl-btn pl-btn--secondary">
                  See live rewards
                </a>
              </div>
            </div>
          </section>
        </main>

        <footer className="pl-wrap">
          <div className="pl-foot">
            <div className="pl-foot__brand">
              <span className="pl-logo">
                <Logo />
              </span>
              <p className="t-small muted">
                Customer research for on-chain businesses: wallet signals, AI voice interviews, USDC rewards.
              </p>
              <Link href="/research" className="pl-btn pl-btn--secondary pl-btn--sm">
                Start a study
              </Link>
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
          <div className="pl-foot__base">
            <p className="t-caption muted">© 2026 Polliny. Rewards pay for completed interviews, never for opinions.</p>
            <ChainAddresses />
            <p className="pl-foot__net t-caption">
              <span className="pl-livedot" aria-hidden />
              Solana devnet. Test USDC only, no real money moves.
            </p>
          </div>
        </footer>
      </div>
    </LiveProvider>
  );
}
