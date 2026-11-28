import type { Metadata } from "next";
import { C, Code, DocPage, Note, Section, Table } from "../parts";

export const metadata: Metadata = {
  title: "How it works",
  description: "The research loop end to end: cohort analysis, study draft, funding, interview, reward and findings.",
};

const DIAGRAM = `mainnet wallet history ─► cohort metrics ─► drafted study
                                             │ sponsor edits, funds (devnet)
                                             ▼
participant ─ signs ─► eligible? ─► slot reserved ─► voice interview
                                                      │ signed completion
                                                      ▼
findings ◄─ transcript                objective completion check
(quotes verified)                                     │ verifier signs
                                                      ▼
                                 allocate + pay out (exact USDC reward)`;

export default function HowItWorks() {
  return (
    <DocPage
      href="/docs/how-it-works"
      title="How it works"
      lead="One study, from a behavioral signal on chain to a paid reward and a findings report. Each step names who acts and what is checked."
      summary={[
        <>The sponsor supplies the cohort (up to 25 wallets) and the programs to look at.</>,
        <>Polliny drafts the study; the sponsor edits it, funds it and publishes it. Nothing goes live without that approval.</>,
        <>A participant proves wallet ownership by signing a message. No transaction, no account.</>,
        <>A reward needs an objective completion check plus a relevance review. Sentiment never counts.</>,
      ]}
      toc={[
        { id: "flow", label: "The flow" },
        { id: "detect", label: "1. Detect" },
        { id: "investigate", label: "2. Investigate" },
        { id: "interview", label: "3. Interview" },
        { id: "reward", label: "4. Reward" },
        { id: "understand", label: "5. Understand" },
        { id: "states", label: "Study and reward states" },
      ]}
    >
      <Section id="flow" title="The flow">
        <Code title="research loop" code={DIAGRAM} />
      </Section>

      <Section id="detect" title="1. Detect">
        <p>
          The sponsor picks a program (Jupiter, Raydium, Orca, or any program id they name) and pastes up to 25 wallets
          from their own community. Polliny reads each wallet&apos;s public mainnet history and computes deterministic
          metrics: direct calls to the program and days since the last one. A swap routed through Jupiter counts for
          Jupiter, not the pool it routes into.
        </p>
        <p>
          The result is a <strong>snapshot</strong> that names its network, RPC host and scan window, so every number
          in the study can be traced back to its source. Polliny does not watch a protocol on its own yet; the sponsor
          brings the cohort.
        </p>
      </Section>

      <Section id="investigate" title="2. Investigate">
        <p>
          From the snapshot&apos;s metrics only, Polliny drafts a study: title, objective, rationale, eligibility rules,
          an interview guide (opening question, questions, follow-up rules, topics to avoid), completion criteria, the
          reward and the participant count. The server clamps every number and computes the funding amounts itself.
        </p>
        <p>
          The draft is a proposal. The sponsor edits it in the console, deposits USDC from their own wallet, reserves
          the study budget on chain and publishes. Publishing fails with <C>402</C> until the on-chain study account holds
          the draft&apos;s exact reward and participant count.
        </p>
      </Section>

      <Section id="interview" title="3. Interview">
        <p>The participant opens the shared link (<C>/s/:id</C>) and:</p>
        <ol>
          <li>Connects a wallet and signs a single-use challenge bound to the domain, the study, the wallet and a 5-minute expiry.</li>
          <li>Accepts the consent text, which says what is read, what is stored and who processes it.</li>
          <li>Passes the study&apos;s eligibility rules, checked against the wallet&apos;s public history.</li>
          <li>Reserves a reward slot (held 15 minutes until the call starts, then for the call itself).</li>
          <li>Talks to the AI interviewer in the browser. It knows the study context, for example when the wallet last used the protocol.</li>
        </ol>
      </Section>

      <Section id="reward" title="4. Reward">
        <p>
          When the call ends, a signed completion event (or a server-side fetch of the conversation) marks the session.
          The browser&apos;s own &ldquo;call ended&rdquo; signal is never trusted. The published criteria decide: the call
          finished, lasted at least the minimum duration and had at least the minimum number of participant turns.
        </p>
        <p>
          On the first claim Polliny checks only whether the answers address the study. If they look off-topic, the
          reward waits for a person at the sponsor to approve or reject it. Then the verifier key allocates the reward
          from the study budget and anyone can pay it out in the same slot. The participant receives the exact
          advertised amount.
        </p>
        <Note title="Rewards never depend on opinions">
          Positive and negative feedback are paid the same. The AI never refuses a reward on its own; an off-topic
          interview goes to the sponsor for a human decision.
        </Note>
      </Section>

      <Section id="understand" title="5. Understand">
        <p>
          Completed transcripts feed the study report: a summary, observed facts, themes backed by quotes that are
          checked against the transcripts, recommendations tied to those themes, and the study&apos;s limitations. The sponsor can regenerate the report as more interviews complete.
          Wallet addresses are not sent for analysis.
        </p>
      </Section>

      <Section id="states" title="Study and reward states">
        <Table
          head={["Object", "State", "Meaning"]}
          rows={[
            ["Study", "draft", "Editable. Not visible to participants."],
            ["Study", "live", "Published with its budget reserved on chain. Accepts interviews until full."],
            ["Study", "closed", "No new interviews. Unallocated budget can return to the sponsor's vault."],
            ["Reward", "allocated", "Locked for the wallet from the study budget, payout pending."],
            ["Reward", "paid", "Sent to the participant's wallet. Visible on Solana Explorer."],
            ["Reward", "unavailable", "The allocation or payout failed. Not paid; shown muted on the ledger."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
