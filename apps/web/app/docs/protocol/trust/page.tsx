import type { Metadata } from "next";
import { C, DocPage, Note, Section, Table } from "../../parts";

export const metadata: Metadata = {
  title: "Trust and privacy",
  description: "What the chain enforces, what the Polliny server decides, and what data goes where.",
};

export default function Trust() {
  return (
    <DocPage
      href="/docs/protocol/trust"
      title="Trust and privacy"
      lead="Settlement is not trustless, and these docs say so plainly. The chain fixes the money; the Polliny server decides whether an interview counts. Here is exactly where that line sits."
      summary={[
        <>A server-side verifier key decides that an interview met the published, objective criteria.</>,
        <>The chain limits that key to the fixed reward, from the reserved budget, once per wallet per study.</>,
        <>AI never signs, never moves money and never refuses a reward on its own.</>,
        <>Only the wallet, the amount and a 32-byte hash go on chain. No audio is stored.</>,
      ]}
      toc={[
        { id: "boundary", label: "The trust boundary" },
        { id: "checks", label: "Security checks" },
        { id: "data", label: "Where data goes" },
        { id: "limits", label: "Known limits" },
      ]}
    >
      <Section id="boundary" title="The trust boundary">
        <Table
          head={["Who", "Can", "Cannot"]}
          rows={[
            [
              "Sponsor",
              "Edit, fund, publish and close its studies. Approve or reject flagged interviews.",
              "Change the reward or participant count after reserving. Take back an allocated reward.",
            ],
            [
              "Verifier key (server)",
              "Allocate the study's fixed reward to a registered wallet that passed the check.",
              "Choose the amount, pay a wallet twice in a study, exceed the participant count, cancel an allocated reward.",
            ],
            [
              "AI analysis",
              "Draft studies, check whether answers address the study, write findings.",
              "Sign anything, reach settlement code, or refuse a reward. Off-topic goes to the sponsor.",
            ],
            ["Anyone", "Pay out an allocated reward. Read every vault, study and payout.", "Redirect a reward to another wallet."],
          ]}
        />
      </Section>

      <Section id="checks" title="Security checks">
        <ul>
          <li>
            <strong>Human approval before funding.</strong> Publishing returns <C>402</C> until the study account holds the
            draft&apos;s exact reward and participant count.
          </li>
          <li>
            <strong>Keys stay server-side.</strong> The verifier key and every provider key are read only on the server.
          </li>
          <li>
            <strong>Authenticated, idempotent completion.</strong> The completion webhook checks an HMAC signature and its
            timestamp, dedupes on the signed body and completes only the session bound to that conversation.
          </li>
          <li>
            <strong>Single-use challenges.</strong> Participant challenges expire after 5 minutes and work once.
          </li>
          <li>
            <strong>Consent first.</strong> Verification fails without <C>consent: true</C>; the consent version is
            stored.
          </li>
        </ul>
      </Section>

      <Section id="data" title="Where data goes">
        <Table
          head={["Data", "Where", "Who sees it"]}
          rows={[
            ["Wallet, amount, 32-byte reward reference", "Solana devnet", "Public"],
            ["Wallet's public history", "Read from Solana mainnet", "Used for eligibility and interview context"],
            ["Transcript", "Polliny database (server-only access)", "Analyzed into findings for the sponsor"],
            ["Audio", "Not stored by Polliny", "Processed live by the voice provider"],
            ["Wallet address in analysis", "Never sent", "Not part of findings"],
          ]}
        />
        <Note title="Processors">
          The consent text each participant accepts names the voice and AI providers that process the interview.
        </Note>
      </Section>

      <Section id="limits" title="Known limits">
        <ul>
          <li>Wallet activity is not proof of identity or humanity. The only Sybil limit is one reward per wallet per study.</li>
          <li>Polliny analyzes cohorts the sponsor supplies; it does not detect anomalies on a protocol by itself yet.</li>
          <li>
            The older affiliate instruction <C>lock_commission</C> still exists in the program. A leaked verifier key could
            use it against a vault&apos;s free balance, not against reserved study budgets.
          </li>
          <li>The console and the landing poll every few seconds rather than streaming updates.</li>
        </ul>
      </Section>
    </DocPage>
  );
}
