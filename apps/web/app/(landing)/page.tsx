/* eslint-disable @next/next/no-img-element -- a decorative, grayscale backdrop behind the product shot */
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { PublicLedger } from "@/lib/research/contract";
import { Logo } from "@/components/ui";
import { API_CALLS } from "./AgentPanel";
import { LiveProvider, type LiveStatus } from "./DemoLive";
import {
  ArrowRight,
  IlBudget,
  IlCompletionChecks,
  IlInterview,
  IlLink,
  IlLock,
  IlRelease,
  IlVerifierOnly,
} from "./Illustrations";
import { HeroSession } from "./HeroSessionPanel";
import { ExampleVault, LiveTicker } from "./LiveBlocks";
import { ClaudeLogo, ElevenLabsLogo, SolanaLogo, UsdcLogo } from "./Logos";
import { SectionHead, SiteFooter, SiteHeader, readLedger } from "./Site";
import { type DemoStudy, readDemoStudy } from "@/lib/research/demo";
import { JoinStudy } from "./JoinStudy";
import "./landing.css";

export const metadata: Metadata = {
  title: "Polliny — on-chain customer research",
  description:
    "Don't just track wallets. Understand the people behind them: behavioral signals on Solana, AI voice interviews and USDC rewards in escrow.",
};

export default function HomePage() {
  return (
    <Suspense fallback={<Landing ledger={null} status="loading" demo={null} />}>
      <LiveLanding />
    </Suspense>
  );
}

async function LiveLanding() {
  await connection();
  const [{ ledger, status }, demo] = await Promise.all([readLedger(), readDemoStudy()]);
  return <Landing ledger={ledger} status={status} demo={demo} />;
}

/** The hero's one-glance summary of the loop; section 02 tells each step in full. */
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
    body: "A participant signs with the wallet, qualifies from its own history and talks to Polliny, the AI voice interviewer.",
    Figure: IlInterview,
  },
  {
    title: "Reward and understand",
    body: "A completed interview releases the exact reward on chain. Polliny turns transcripts into quoted findings.",
    Figure: IlRelease,
  },
];

/** Three ways a crypto team asks its users; the first two are how it is usually done today. */
const COMPARE_COLS = ["Forms and quests", "Discord DMs"] as const;

const COMPARE = [
  {
    label: "Who answers",
    others: ["Anyone with the link", "Whoever is active in your server"],
    polliny: "Wallets whose own history fits the study",
  },
  {
    label: "Keeping farmers out",
    others: ["A captcha and a wallet connect", "Moderators judging by hand"],
    polliny: "Eligibility from real transactions, one reward per wallet",
  },
  {
    label: "Depth of answers",
    others: ["Multiple choice and short text", "Depends on who replies"],
    polliny: "A voice interview that asks why and follows up",
  },
  {
    label: "Paying people",
    others: ["Points or a later airdrop", "Sent by hand, wallet by wallet"],
    polliny: "USDC released from escrow when the interview completes",
  },
  {
    label: "Findings",
    others: ["A spreadsheet to read", "Threads to scroll back through"],
    polliny: "Themes with quotes checked against transcripts",
  },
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
    Figure: IlCompletionChecks,
  },
  {
    title: "Paid out by the program",
    body: "The verifier can only send a study’s fixed reward to the verified wallet, once. The interviewer and the analysis never touch funds.",
    Figure: IlVerifierOnly,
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
    a: "With your consent, the interview transcript and your wallet address. No audio is stored and wallet addresses are not used in the analysis. Only the wallet and the amount go on chain.",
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

function Mark({ yes }: { yes: boolean }) {
  return (
    <span className={`pl-compare__chip pl-compare__chip--${yes ? "yes" : "no"}`}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d={yes ? "M4 8.5l2.6 2.5L12 5.5" : "M5 5l6 6M11 5l-6 6"} />
      </svg>
    </span>
  );
}

function Landing({
  ledger,
  status,
  demo,
}: {
  ledger: PublicLedger | null;
  status: LiveStatus;
  demo: DemoStudy | null;
}) {
  const joinLabel = demo ? "Try the demo study" : "Take part in a study";
  return (
    <LiveProvider initial={ledger} status={status}>
      <div className="pl">
        <SiteHeader />

        <main id="top">
          <section className="pl-wrap pl-hero" aria-labelledby="hero-title">
            <h1 id="hero-title" className="t-display">
              Don’t just track wallets.{" "}
              <br />
              <span className="muted">Understand the people behind them.</span>
            </h1>
            <div className="pl-btns">
              <Link href="/research" className="pl-btn pl-btn--primary">
                Launch a study
              </Link>
              <a href="#join" className="pl-btn pl-btn--secondary">
                {joinLabel}
              </a>
            </div>
            <div className="pl-hero__grid">
              <div className="pl-shot pl-shot--hero">
                <img src="/landing/1fb66be68e0cf057f6aac34eed052f08.jpg" alt="" />
                <HeroSession />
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
                  <a href="#how" className="pl-hero__how">
                    See how it works <ArrowRight />
                  </a>
                </div>
              </div>
            </div>
          </section>

          <JoinStudy demo={demo} />

          <section className="pl-wrap" aria-label="Built on">
            <div className="pl-logos">
              <p className="t-small muted">
                Rewards settle in USDC on Solana.{" "}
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
                  One escrow, two sides.{" "}
                  <br />
                  <span className="muted">Sponsors fund the questions. Participants are paid for answers.</span>
                </p>
                <p className="t-lead pl-lead">
                  A sponsor turns an on-chain signal into a study and funds a USDC vault. Eligible wallets take a
                  short voice interview and receive a fixed reward once it is verified complete.
                </p>
              </SectionHead>
              <div className="pl-body pl-sides">
                <article id="sponsors" className="pl-card pl-side">
                  <div className="pl-side__head">
                    <span className="t-small muted">For sponsors</span>
                    <h3 className="t-heading">Ask the wallets that went quiet why</h3>
                    <p className="t-body muted">
                      Bring a wallet cohort, get a study proposal, fund the rewards. Pay only for completed interviews.
                    </p>
                  </div>
                  <ExampleVault />
                  <Link href="/research" className="t-body pl-tlink">
                    Open the sponsor console <ArrowRight />
                  </Link>
                </article>
                <article id="participants" className="pl-card pl-side">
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
                  <a href="#join" className="t-body pl-tlink">
                    {joinLabel} <ArrowRight />
                  </a>
                </article>
              </div>
            </div>
          </section>

          <section id="how" aria-labelledby="how-title">
            <div className="pl-wrap">
              <div className="pl-sec" style={{ paddingBottom: 0 }}>
                <SectionHead id="how-title" n="02" name="How it works">
                  <p className="t-title">
                    From a signal to a finding{" "}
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
              <SectionHead id="diff-title" n="03" name="Why it is different">
                <p className="t-title">
                  Asking your users{" "}
                  <br />
                  <span className="muted">without the farmers</span>
                </p>
                <p className="t-lead pl-lead">
                  Most crypto teams ask through a form, a quest or a DM. Polliny asks the wallets that fit, in their own
                  voice, and pays them from escrow.
                </p>
              </SectionHead>
              <div className="pl-body pl-compare">
                <table>
                  <colgroup>
                    <col className="pl-compare__col-label" />
                    <col />
                    <col />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className="pl-compare__corner t-caption muted">
                        Compared on
                      </th>
                      {COMPARE_COLS.map((c) => (
                        <th key={c} scope="col">
                          <span className="t-small muted">{c}</span>
                        </th>
                      ))}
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
                        {r.others.map((text, i) => (
                          <td key={COMPARE_COLS[i]} className="t-body muted" data-col={COMPARE_COLS[i]}>
                            <span className="pl-compare__cell">
                              <Mark yes={false} />
                              {text}
                            </span>
                          </td>
                        ))}
                        <td className="pl-compare__us t-body" data-col="Polliny">
                          <span className="pl-compare__cell">
                            <Mark yes />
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

          <section className="pl-wrap" aria-labelledby="api-title">
            <div className="pl-card pl-api">
              <div className="pl-api__text">
                <span className="t-small muted">For developers</span>
                <h2 id="api-title" className="t-heading">
                  Built API-first for on-chain teams
                </h2>
                <p className="t-body muted">
                  Five REST calls cover the loop, from a wallet cohort to a paid interview. Sign in with a wallet; no
                  API key to request.
                </p>
              </div>
              <ol className="pl-api__calls" aria-label="The five calls">
                {API_CALLS.map((c) => (
                  <li key={c.name} className="t-code-small">
                    {c.name}
                  </li>
                ))}
              </ol>
              <Link href="/developers" className="pl-btn pl-btn--secondary pl-api__cta">
                Read the API guide <ArrowRight />
              </Link>
            </div>
          </section>

          <section className="pl-wrap" aria-labelledby="why-title">
            <div className="pl-sec">
              <SectionHead id="why-title" n="04" name="Why on chain">
                <p className="t-title">
                  The rewards are where{" "}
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

          <LiveTicker />

          <section id="faq" className="pl-wrap" aria-labelledby="faq-title">
            <div className="pl-sec">
              <div className="pl-head">
                <h2 id="faq-title" className="t-title">
                  <span className="pl-head__n">05</span>Questions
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
                Ask the people behind the wallets.{" "}
                <br />
                <span className="muted">Turn an on-chain signal into a funded study in minutes.</span>
              </h2>
              <div className="pl-btns">
                <Link href="/research" className="pl-btn pl-btn--primary">
                  Launch a study
                </Link>
                <a href="#join" className="pl-btn pl-btn--secondary">
                  {joinLabel}
                </a>
              </div>
            </div>
          </section>
        </main>

        <SiteFooter />
      </div>
    </LiveProvider>
  );
}
