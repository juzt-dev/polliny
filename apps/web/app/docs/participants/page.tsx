import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, Note, Section, Table } from "../parts";

export const metadata: Metadata = {
  title: "Take part",
  description: "What happens when you open a Polliny study link: consent, wallet check, voice interview and reward.",
};

export default function TakePart() {
  return (
    <DocPage
      href="/docs/participants"
      title="Take part in a study"
      lead="A sponsor shared a study link with you. You talk for a few minutes about how you use their product and receive a fixed USDC reward, whatever your opinion is."
      summary={[
        <>You need a Solana wallet in your browser and a microphone.</>,
        <>Your wallet signs a message to prove it is yours. It never approves a payment to anyone.</>,
        <>The reward depends on the published criteria only, never on whether your feedback is positive or negative.</>,
        <>Nothing but your wallet and the amount goes on chain.</>,
      ]}
      toc={[
        { id: "steps", label: "The three steps" },
        { id: "consent", label: "1. Consent and verify" },
        { id: "interview", label: "2. Voice interview" },
        { id: "reward", label: "3. Completion and reward" },
        { id: "problems", label: "If something goes wrong" },
        { id: "privacy", label: "Your data" },
      ]}
    >
      <Section id="steps" title="The three steps">
        <p>
          The study page (<span className="mono">/s/…</span>) shows the sponsor&apos;s objective, the reward, the slots
          left and the completion criteria before you do anything.
        </p>
      </Section>

      <Section id="consent" title="1. Consent and verify">
        <p>
          Read the consent items and tick each one. They say what Polliny reads (your wallet&apos;s public history),
          what it stores (the transcript, not the audio), who processes the interview, and how the reward is decided.
        </p>
        <p>
          Connect your wallet and sign the challenge. It is a plain message bound to this site, this study, your wallet
          and a 5-minute expiry, so it cannot be reused. Polliny then checks the study&apos;s eligibility rules against
          your wallet&apos;s public on-chain history, for example how often you used a protocol and when you last did.
        </p>
      </Section>

      <Section id="interview" title="2. Voice interview">
        <p>
          Start the interview when you are ready; the browser asks for microphone access. Your slot is held for 15
          minutes before you start. The AI interviewer asks the sponsor&apos;s questions and follows up on your answers.
          Speak naturally and end the call when you are done.
        </p>
      </Section>

      <Section id="reward" title="3. Completion and reward">
        <p>
          Polliny verifies the call on its server (the browser&apos;s own &ldquo;finished&rdquo; signal is not trusted)
          and shows you each criterion: call length and number of answers against what the study requires.
        </p>
        <p>
          Then claim. On your first claim your wallet approves a one-time registration on devnet; if it has too little
          devnet SOL for the fee, Polliny tops it up with a small amount first, once per wallet. The reward is then
          allocated and paid to your wallet in one go, with links to the transactions on Solana Explorer.
        </p>
        <Note title="Off-topic answers">
          If an automatic check thinks your answers were not about the study, a person at the sponsor reviews the
          interview. Claim again once it is approved. The check never looks at whether you liked the product.
        </Note>
      </Section>

      <Section id="problems" title="If something goes wrong">
        <Table
          head={["You see", "What it means"]}
          rows={[
            ["Not eligible", "Your wallet's history does not match the study's rules. Try another study."],
            ["Study is closed or full", "Every reward slot is taken or the sponsor closed it."],
            ["Reservation expired", "The call did not start within 15 minutes. Start again."],
            ["Did not meet the criteria", "The call was shorter or had fewer answers than the study requires."],
            ["Already claimed", "This wallet was already paid for this study. One reward per wallet per study."],
          ]}
        />
      </Section>

      <Section id="privacy" title="Your data">
        <p>
          The chain holds only your wallet, the amount and a 32-byte reference. The transcript is stored by Polliny for
          the study and analyzed into anonymized findings for the sponsor; your wallet address is not part of that
          analysis. More in <Link href="/docs/protocol/trust">Trust and privacy</Link>.
        </p>
      </Section>
    </DocPage>
  );
}
