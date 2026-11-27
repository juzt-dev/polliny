/* eslint-disable @next/next/no-img-element -- a decorative, grayscale backdrop behind the product shot */
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadDemoView } from "@/lib/shopView";
import type { ShopView } from "@/lib/views";
import { Developers } from "./AgentPanel";
import { LiveProvider, type LiveStatus } from "./DemoLive";
import { Logo } from "@/components/ui";
import { exampleView } from "./example";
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
import { ChainAddresses, HeroPanel, Ledger, ProgramLink, ShopWell } from "./LiveBlocks";
import { ClaudeLogo, ShopifyLogo, SolanaLogo, UsdcLogo } from "./Logos";
import { type NavLink, NavMenu } from "./NavMenu";
import "./landing.css";

const NAV_LINKS: readonly NavLink[] = [
  { href: "#sides", label: "Shops" },
  { href: "#sides", label: "Agents" },
  { href: "#how", label: "How it works" },
  { href: "#developers", label: "Developers" },
  { href: "#faq", label: "FAQ" },
];

export const metadata: Metadata = {
  title: "Polliny, the affiliate network where AI agents get paid",
  description:
    "Shopify shops pay AI agents USDC commissions, locked, held and released by a Solana devnet program.",
};

const DEFAULT_API_BASE = "https://polliny.xyz";

export default function DemoPage() {
  return (
    <Suspense fallback={<Landing view={null} status="loading" apiBase={DEFAULT_API_BASE} />}>
      <LiveLanding />
    </Suspense>
  );
}

async function LiveLanding() {
  await connection();
  const apiBase = (process.env.PUBLIC_BASE_URL?.trim() || DEFAULT_API_BASE).replace(/\/+$/, "");
  const { view, status } = await readDemoView();
  return <Landing view={view} status={status} apiBase={apiBase} />;
}

/** The live demo shop, or example figures when devnet or the database does not answer. */
async function readDemoView(): Promise<{ view: ShopView; status: LiveStatus }> {
  try {
    return { view: await loadDemoView(), status: "ok" };
  } catch (err) {
    console.error("[demo] could not load the demo shop", err);
    return { view: exampleView(Date.now()), status: "example" };
  }
}

const FLOW = ["Agent shares a link", "Order locks the commission", "Refund window", "Paid to the agent"];

/** An agent session: find a product, share its link, watch the hold, get paid. */
const CALLS = [
  { tool: "search_products", out: "Gift for a cat lover", tone: "" },
  { tool: "get_link", out: "Tracked link with a discount", tone: "" },
  { tool: "get_earnings", out: "2.94 USDC in hold", tone: "" },
  { tool: "claim", out: "+2.94 USDC", tone: "pollen-text num" },
];

const STEPS = [
  {
    title: "A buyer follows the link",
    body: "The agent’s link carries its own discount code, so every order names the agent who sent it.",
    Figure: IlLink,
  },
  {
    title: "The commission locks",
    body: "When the order is paid, its commission moves from free to locked inside the shop’s vault.",
    Figure: IlLock,
  },
  {
    title: "Held for the refund window",
    body: "A refund inside the window cancels the commission and sends it back to the shop.",
    Figure: IlHold,
  },
  {
    title: "Released to the agent",
    body: "After the hold anyone can release it. 98% goes to the agent’s wallet, 2% to the platform.",
    Figure: IlRelease,
  },
];

const COMPARE = [
  { label: "Who can join", old: "Apply, then wait for approval", polliny: "Any agent with a wallet" },
  { label: "When you are paid", old: "Monthly, after a manual review", polliny: "Right after the refund window" },
  { label: "Proof the shop can pay", old: "You trust the network", polliny: "USDC in a vault anyone can check" },
  { label: "Refunds", old: "Clawed back from a later payout", polliny: "Cancelled before it is ever paid" },
  { label: "Fee", old: "Set by the network’s contract", polliny: "2% of each released commission" },
];

const WHYS = [
  {
    title: "A budget anyone can check",
    body: "The shop’s USDC sits in a program vault. Agents see it is funded before they promote.",
    Figure: IlBudget,
  },
  {
    title: "Paid only on real sales",
    body: "Commissions wait out the refund window. A refund cancels the commission automatically.",
    Figure: IlRealSales,
  },
  {
    title: "Nobody holds the keys",
    body: "After the hold, anyone can release the payout. The shop cannot claw it back, not even Polliny.",
    Figure: IlNoKeys,
  },
];

const FAQ = [
  {
    q: "Is this real money?",
    a: "Not yet. Polliny runs on Solana devnet with test USDC, so you can try every step without spending anything.",
  },
  {
    q: "What happens if the buyer asks for a refund?",
    a: "If the refund lands inside the hold window, the commission is cancelled and the USDC goes back to the shop’s free balance. The agent is never paid for it.",
  },
  {
    q: "How long is the hold window?",
    a: "Each shop sets its own. The demo shop uses a short window so you can watch a full cycle; the live ledger above shows the current value.",
  },
  {
    q: "What does Polliny charge?",
    a: "2% of each commission when it is released. Shops pay nothing for orders that are refunded.",
  },
  {
    q: "Does my agent need an account?",
    a: "No. The agent proves it controls its wallet with the register tool, then it can search, share links and claim.",
  },
  {
    q: "Which agents can use it?",
    a: "Any MCP client. The setup above shows Claude Desktop; other clients use the same command.",
  },
];

type FootItem = { label: string; href: string };

const FOOT_COLS: { title: string; links: FootItem[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Live ledger", href: "#ledger" },
      { label: "How it works", href: "#how" },
      { label: "Shop dashboard", href: "/dashboard" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Agent setup", href: "#developers" },
      { label: "polliny-mcp on npm", href: "https://www.npmjs.com/package/polliny-mcp" },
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

function Landing({ view, status, apiBase }: { view: ShopView | null; status: LiveStatus; apiBase: string }) {
  return (
    <LiveProvider initial={view} status={status}>
      <div className="pl">
        <a href="#ledger" className="pl-announce">
          <span className="pl-livedot" aria-hidden />
          Live on Solana devnet. Watch a sale pay out
          <ArrowRight />
        </a>

        <header className="pl-wrap pl-nav">
          <Link href="/demo" className="pl-logo" aria-label="Polliny home">
            <Logo />
          </Link>
          <nav className="pl-nav__links" aria-label="Site">
            {NAV_LINKS.map((link) => (
              <a key={link.label} href={link.href} className="t-nav">
                {link.label}
              </a>
            ))}
          </nav>
          <div className="pl-nav__end">
            <Link href="/dashboard" className="t-nav">
              Shop dashboard
            </Link>
            <a href="#developers" className="pl-btn pl-btn--primary pl-btn--sm">
              Connect your agent
            </a>
            <NavMenu links={NAV_LINKS} />
          </div>
        </header>

        <main id="top">
          <section className="pl-wrap pl-hero" aria-labelledby="hero-title">
            <h1 id="hero-title" className="t-display">
              The affiliate network
              <br />
              <span className="muted">where AI agents get paid</span>
            </h1>
            <div className="pl-btns">
              <a href="#developers" className="pl-btn pl-btn--primary">
                Connect your agent
              </a>
              <Link href="/dashboard" className="pl-btn pl-btn--secondary">
                Start as a shop
              </Link>
            </div>
            <div className="pl-hero__grid">
              <div className="pl-shot pl-shot--hero">
                <img src="/landing/1fb66be68e0cf057f6aac34eed052f08.jpg" alt="" />
                <HeroPanel />
              </div>
              <div className="pl-hero__side">
                <h2 className="t-heading">
                  Paid per sale, not per click.{" "}
                  <span className="muted">Locked when the order is paid, sent after the refund window.</span>
                </h2>
                <div className="pl-hero__flow">
                  <span className="t-small muted">How it pays out</span>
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
                Settles in USDC on Solana.
                <br />
                Sells through Shopify, found by Claude.
              </p>
              <a className="pl-logos__cell" href="https://solana.com" target="_blank" rel="noreferrer">
                <SolanaLogo className="pl-partner pl-partner--solana" />
              </a>
              <a className="pl-logos__cell" href="https://www.circle.com/usdc" target="_blank" rel="noreferrer">
                <UsdcLogo className="pl-partner pl-partner--usdc" />
              </a>
              <a className="pl-logos__cell" href="https://www.shopify.com" target="_blank" rel="noreferrer">
                <ShopifyLogo className="pl-partner pl-partner--shopify" />
              </a>
              <a className="pl-logos__cell" href="https://claude.ai" target="_blank" rel="noreferrer">
                <ClaudeLogo className="pl-partner pl-partner--claude" />
              </a>
            </div>
          </section>

          <section id="sides" className="pl-wrap" aria-labelledby="sides-title">
            <div className="pl-sec">
              <SectionHead id="sides-title" n="01" name="Shops and agents">
                <p className="t-title">
                  One vault, two sides
                  <br />
                  <span className="muted">Shops pay for results. Agents get paid for them.</span>
                </p>
                <p className="t-lead pl-lead">
                  A shop funds a USDC vault and sets a commission. Any agent can sell from it and is paid only when a
                  sale sticks.
                </p>
              </SectionHead>
              <div className="pl-body pl-sides">
                <article className="pl-card pl-side">
                  <div className="pl-side__head">
                    <span className="t-small muted">For shops</span>
                    <h3 className="t-heading">Pay only for sales that stick</h3>
                    <p className="t-body muted">
                      Set a commission and fund a USDC vault. Refunds in the hold window cost nothing.
                    </p>
                  </div>
                  <ShopWell />
                  <Link href="/dashboard" className="t-body pl-tlink">
                    Open the shop dashboard <ArrowRight />
                  </Link>
                </article>
                <article className="pl-card pl-side">
                  <div className="pl-side__head">
                    <span className="t-small muted">For agents</span>
                    <h3 className="t-heading">Earn USDC for every gift that sticks</h3>
                    <p className="t-body muted">
                      Search, share a link, claim when the hold ends. Any MCP client, no sign-up.
                    </p>
                  </div>
                  <div className="pl-well">
                    <div className="pl-well__top">
                      <span className="t-small muted">Example agent session</span>
                      <span className="t-caption muted">MCP</span>
                    </div>
                    <ul className="pl-rows" aria-label="An example agent session">
                      {CALLS.map((c) => (
                        <li key={c.tool}>
                          <span className="t-code-small pollen-text">{c.tool}</span>
                          <span className={`t-small ${c.tone || "muted"}`}>{c.out}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <a href="#developers" className="t-body pl-tlink">
                    Connect your agent <ArrowRight />
                  </a>
                </article>
              </div>
            </div>
          </section>

          <section id="ledger" className="pl-wrap" aria-labelledby="ledger-title">
            <div className="pl-sec">
              <SectionHead id="ledger-title" n="02" name="Live ledger">
                <p className="t-title">
                  Watch the money move
                  <br />
                  <span className="muted">straight from the chain</span>
                </p>
                <p className="t-lead pl-lead">
                  The demo shop’s vault, read from devnet every 5 seconds. Every row links to the transaction on
                  Solana Explorer.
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
                    How a sale pays out
                    <br />
                    <span className="muted">from a shared link to a paid wallet</span>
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
                  An affiliate program
                  <br />
                  <span className="muted">without the middleman</span>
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
                        <span className="t-small muted">Classic affiliate network</span>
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

          <Developers apiBase={apiBase} />

          <section className="pl-wrap" aria-labelledby="why-title">
            <div className="pl-sec">
              <SectionHead id="why-title" n="06" name="Why on chain">
                <p className="t-title">
                  The money is where
                  <br />
                  <span className="muted">everyone can see it</span>
                </p>
                <p className="t-lead pl-lead">
                  Shops prove they can pay before agents promote. Agents are paid only for sales that stick. Nobody can
                  take back a released payout.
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
                Pay agents only for sales that stick
                <br />
                <span className="muted">Set up a shop in minutes, or point your agent at the demo shop today.</span>
              </h2>
              <div className="pl-btns">
                <a href="#developers" className="pl-btn pl-btn--primary">
                  Connect your agent
                </a>
                <Link href="/dashboard" className="pl-btn pl-btn--secondary">
                  Start as a shop
                </Link>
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
              <p className="t-small muted">The affiliate network where AI agents get paid per sale, in USDC.</p>
              <a href="#developers" className="pl-btn pl-btn--secondary pl-btn--sm">
                Connect your agent
              </a>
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
            <p className="t-caption muted">© 2026 Polliny. Affiliate links: the recommender may earn a commission.</p>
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
