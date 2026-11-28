import type { Metadata } from "next";
import Link from "next/link";
import { C, Code, DocPage, Note, Section } from "../../parts";

export const metadata: Metadata = {
  title: "Run a study",
  description: "Sign in, analyze a cohort, edit the drafted study, fund the rewards, publish and read the report.",
};

const WALLET = `solana-keygen new -o ~/polliny-sponsor.json
solana airdrop 1 --url devnet --keypair ~/polliny-sponsor.json`;

const CLOSE = `cd apps/web
SPONSOR_KEYPAIR=~/polliny-sponsor.json node --import tsx scripts/close-study.ts <campaignId>`;

export default function RunAStudy() {
  return (
    <DocPage
      href="/docs/sponsors/run-a-study"
      title="Run a study"
      lead="Everything happens in the sponsor console at /research. A study goes from cohort to shared link in six steps, and you approve every one of them."
      summary={[
        <>You need a Solana wallet with devnet SOL (fees) and devnet USDC (rewards).</>,
        <>Polliny drafts the study. You edit it, fund it and publish it; nothing is sent to participants before that.</>,
        <>The reward and participant count are fixed once the budget is reserved on chain.</>,
        <>Off-topic interviews wait for your approve or reject decision before anyone is paid.</>,
      ]}
      toc={[
        { id: "before", label: "Before you start" },
        { id: "sign-in", label: "1. Sign in" },
        { id: "analyze", label: "2. Analyze a cohort" },
        { id: "edit", label: "3. Edit the draft" },
        { id: "fund", label: "4. Fund the rewards" },
        { id: "publish", label: "5. Publish and share" },
        { id: "report", label: "6. Review and read the report" },
        { id: "close", label: "Close a study" },
      ]}
    >
      <Section id="before" title="Before you start">
        <p>
          Use a wallet you control in a browser extension such as Phantom, set to devnet. Fund it with devnet SOL from{" "}
          <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>{" "}
          and test USDC from{" "}
          <a href="https://faucet.circle.com" target="_blank" rel="noreferrer">
            faucet.circle.com
          </a>
          . Devnet tokens have no value. From the command line:
        </p>
        <Code title="terminal" code={WALLET} />
      </Section>

      <Section id="sign-in" title="1. Sign in">
        <p>
          Open <Link href="/research">the sponsor console</Link> and connect your wallet. You sign one message (no
          transaction); it opens a 12-hour session. The API uses the same session cookie.
        </p>
      </Section>

      <Section id="analyze" title="2. Analyze a cohort">
        <p>
          Pick the programs your users interact with and paste up to 25 wallets from your community. Set how many days
          of inactivity count as &ldquo;gone quiet&rdquo; (1 to 365) and how many transactions to scan per wallet (5 to
          100). Polliny reads the public mainnet history and returns a snapshot with the cohort&apos;s metrics and its
          sources.
        </p>
      </Section>

      <Section id="edit" title="3. Edit the draft">
        <p>
          Generate the study from the snapshot. You get a draft with a title, objective, eligibility rules, an interview
          guide, completion criteria, a reward per participant (default 5 USDC, at most 50) and a participant count (at
          most 200). Change anything you like; invalid values are rejected, not silently clamped.
        </p>
        <ul>
          <li>
            <strong>Eligibility</strong>: minimum interactions with the target programs and minimum days since the last
            one.
          </li>
          <li>
            <strong>Completion</strong>: minimum call length (30 to 900 seconds) and minimum participant turns (1 to
            20). These are published to participants before they start.
          </li>
          <li>
            <strong>Guide</strong>: an opening question and at least one question, plus follow-up rules and topics to
            avoid.
          </li>
        </ul>
      </Section>

      <Section id="fund" title="4. Fund the rewards">
        <p>The funding panel walks three transactions, each signed in your wallet:</p>
        <ol>
          <li>
            <strong>Open a reward vault</strong>: your program account and USDC vault, once per wallet (about 0.004 SOL
            rent).
          </li>
          <li>
            <strong>Deposit</strong>: moves devnet USDC from your wallet into the vault, enough for the study budget.
          </li>
          <li>
            <strong>Reserve the study budget</strong>: moves participants × reward (plus the platform fee) from the
            vault&apos;s free balance into the study&apos;s own account.
          </li>
        </ol>
        <Note title="Reward and participants are now fixed">
          After the reservation the draft can still change its wording, but not its reward or participant count. See{" "}
          <Link href="/docs/sponsors/rewards">Rewards and fees</Link> for how the budget is computed.
        </Note>
      </Section>

      <Section id="publish" title="5. Publish and share">
        <p>
          Publish the study. Polliny checks the study account on chain first and refuses (<C>402</C>) until it holds the
          exact budget. Once live, copy the participant link <C>/s/:id</C> and share it with your community.
        </p>
      </Section>

      <Section id="report" title="6. Review and read the report">
        <p>
          The study page shows reserved slots, completed interviews and paid rewards, polling every few seconds. When
          the relevance check flags an interview as off-topic, it appears here with <strong>Approve</strong> and{" "}
          <strong>Reject</strong>. Approving lets the participant claim; rejecting frees the slot.
        </p>
        <p>
          Generate the report once interviews are complete and regenerate it as more come in. It lists a summary,
          observed facts, themes with verified quotes, recommendations and limitations.
        </p>
      </Section>

      <Section id="close" title="Close a study">
        <p>
          A study that will not fill keeps its reserved budget until it is closed. Closing returns the unallocated
          budget to your vault&apos;s free balance; rewards already allocated still pay out. The console has no button
          for this yet, so close it from the command line:
        </p>
        <Code title="terminal" code={CLOSE} />
      </Section>
    </DocPage>
  );
}
