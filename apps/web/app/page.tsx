import Link from "next/link";
import { ResearchBrand } from "@/components/research/Shell";
import "./research.css";

const LOOP = [
  { name: "Detect", text: "A deterministic, source-backed metric flags a cohort, e.g. DEX users who went quiet." },
  { name: "Investigate", text: "Claude proposes the study: objective, eligibility, interview guide and reward." },
  { name: "Approve & fund", text: "You edit everything, then escrow the USDC budget in a Solana program." },
  { name: "Verify", text: "Participants sign with their wallet; eligibility is checked against their on-chain history." },
  { name: "Interview", text: "An ElevenLabs voice agent asks open questions grounded in the verified wallet context." },
  { name: "Reward & understand", text: "Verified completion pays the reward on-chain; Claude turns transcripts into quoted evidence." },
];

export default function Home() {
  return (
    <div className="rs">
      <header className="topbar rs-topbar">
        <div className="wrap">
          <ResearchBrand />
          <nav className="topbar-links" aria-label="Site">
            <Link href="/research">Research console</Link>
          </nav>
        </div>
      </header>
      <main className="wrap rs-landing">
        <p className="rs-eyebrow">Autonomous customer intelligence for on-chain businesses</p>
        <h1>Don&apos;t just track wallets. Understand the people behind them.</h1>
        <p className="lede">
          Blockchain tells you what users do, not why. Polliny turns behavioral signals on Solana into
          research studies, interviews verified wallet holders by voice, and rewards them in USDC through
          programmable escrow.
        </p>
        <div className="rs-actions">
          <Link className="btn" href="/research">
            Open the research console
          </Link>
        </div>

        <ol className="rs-loop" aria-label="How Polliny works">
          {LOOP.map((step, i) => (
            <li key={step.name}>
              <span className="rs-loop-n">{String(i + 1).padStart(2, "0")}</span>
              <h2>{step.name}</h2>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>

        <section className="rs-card rs-trust">
          <h2>What is and isn&apos;t trustless</h2>
          <ul className="rs-bullets">
            <li>The program enforces the budget, the reward amount, one claim per wallet per study and the recipient.</li>
            <li>Interview completion is checked off-chain by Polliny&apos;s verifier against published, objective criteria; neither Claude nor ElevenLabs can move funds.</li>
            <li>Wallet activity is not proof of identity or humanity. Rewards run on Solana devnet with test USDC.</li>
          </ul>
        </section>

        <p className="small muted rs-legacy">
          Affiliate (legacy): <Link href="/demo">live demo shop</Link> · <Link href="/dashboard">shop dashboard</Link>
        </p>
      </main>
    </div>
  );
}
