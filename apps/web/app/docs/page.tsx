import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, Section, Table } from "./parts";

export const metadata: Metadata = {
  // The layout's "%s · Polliny docs" template only reaches child segments, not this page.
  title: { absolute: "Polliny docs" },
  description: "What Polliny does, who it is for and where to start.",
};

const START = [
  {
    href: "/docs/sponsors/run-a-study",
    title: "Run a study",
    desc: "Analyze a wallet cohort, review the drafted study, fund rewards and share the link.",
  },
  {
    href: "/docs/participants",
    title: "Take part",
    desc: "Connect a wallet, check eligibility, do a short voice interview, receive USDC.",
  },
  {
    href: "/docs/developers/api",
    title: "API reference",
    desc: "Every call the sponsor console and the participant portal make, under /api/research.",
  },
  {
    href: "/docs/protocol/escrow",
    title: "Escrow program",
    desc: "The Solana program that reserves each study's budget and pays the exact reward.",
  },
];

export default function DocsOverview() {
  return (
    <DocPage
      href="/docs"
      title="Polliny docs"
      lead="Blockchain shows what users do. Polliny finds out why: it turns a behavior on Solana into a research study, interviews the people behind the wallets by voice, and pays each of them a fixed USDC reward from an on-chain escrow."
      summary={[
        <>Sponsors are on-chain businesses that want to know why users act the way they do.</>,
        <>Participants are wallet holders who match the study and take a short voice interview.</>,
        <>Rewards are reserved on chain before the study opens and paid only for a completed interview, never for an opinion.</>,
        <>Wallet history is read from Solana mainnet. Rewards settle on devnet in test USDC; no real money moves.</>,
      ]}
      toc={[
        { id: "start", label: "Start here" },
        { id: "loop", label: "The research loop" },
        { id: "map", label: "Page map" },
      ]}
    >
      <Section id="start" title="Start here">
        <ul className="dc-cards">
          {START.map((s) => (
            <li key={s.href}>
              <Link href={s.href}>
                <span className="t-body">{s.title}</span>
                <span className="t-small">{s.desc}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="loop" title="The research loop">
        <p>Every study runs the same five steps. Each one is described in detail on its own page.</p>
        <ol className="dc-flow">
          <li>
            <strong>Detect</strong>
            <span className="muted">Scan a cohort&apos;s on-chain history into deterministic metrics.</span>
          </li>
          <li>
            <strong>Investigate</strong>
            <span className="muted">Polliny drafts a study: objective, eligibility, interview guide, reward.</span>
          </li>
          <li>
            <strong>Interview</strong>
            <span className="muted">Eligible wallets take a contextual voice interview in the browser.</span>
          </li>
          <li>
            <strong>Reward</strong>
            <span className="muted">The escrow pays the exact advertised USDC reward to the wallet.</span>
          </li>
          <li>
            <strong>Understand</strong>
            <span className="muted">Transcripts become findings backed by quotes for the sponsor.</span>
          </li>
        </ol>
      </Section>

      <Section id="map" title="Page map">
        <Table
          head={["Section", "Pages", "Read it when"]}
          rows={[
            ["Getting started", "Overview, How it works", "You want the whole picture first."],
            ["Sponsors", "Run a study, Rewards and fees", "You run research for a protocol, wallet or app."],
            ["Participants", "Take part", "Someone shared a study link with you."],
            ["Developers", "API reference, Run locally", "You call the API or run Polliny yourself."],
            ["Protocol", "Escrow program, Trust and privacy", "You want to know what the chain enforces and what it does not."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
