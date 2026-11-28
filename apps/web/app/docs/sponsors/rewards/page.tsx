import type { Metadata } from "next";
import Link from "next/link";
import { C, Code, DocPage, Note, Section, Table } from "../../parts";

export const metadata: Metadata = {
  title: "Rewards and fees",
  description: "How a study budget is computed, who pays the platform fee and what the participant receives.",
};

const MATH = `payout(gross) = gross − floor(gross × fee_bps / 10 000)
gross         = smallest amount with payout(gross) = reward

reward  = 5.000000 USDC   (5 000 000 units)
fee_bps = 200             (2 %)
gross   = 5.102040 USDC   (5 102 040 units, reserved per participant)
payout  = 5.000000 USDC   → participant
fee     = 0.102040 USDC   → platform treasury`;

export default function Rewards() {
  return (
    <DocPage
      href="/docs/sponsors/rewards"
      title="Rewards and fees"
      lead="The participant receives exactly the advertised reward. The platform fee is added on top and paid by the sponsor, never taken from the participant."
      summary={[
        <>Platform fee: 2% at payout, fixed per study when its budget is reserved.</>,
        <>Budget = participants × grossed-up reward. It sits in the study&apos;s own on-chain account.</>,
        <>One reward per wallet per study, enforced by the program.</>,
        <>Unallocated budget returns to your vault when the study closes.</>,
      ]}
      toc={[
        { id: "budget", label: "The study budget" },
        { id: "fee", label: "The platform fee" },
        { id: "limits", label: "Limits" },
        { id: "where", label: "Where the money sits" },
      ]}
    >
      <Section id="budget" title="The study budget">
        <p>
          The program&apos;s payout sends <C>amount − fee</C> to the recipient. So that the participant gets the round
          number you advertised, each reward is grossed up to the smallest amount whose payout equals the reward. The
          console shows this as &ldquo;rewards plus platform fee&rdquo;.
        </p>
        <Code title="reward arithmetic" code={MATH} />
        <p>
          A study with 10 participants at 5 USDC reserves 51.0204 USDC. The participant count and reward cannot change
          after the reservation.
        </p>
      </Section>

      <Section id="fee" title="The platform fee">
        <p>
          The program reads <C>fee_bps</C> (currently 200, i.e. 2%) from its config when the study budget is reserved
          and stores it in the study. Every reward of that study pays at that fee, even if the config changes later.
        </p>
      </Section>

      <Section id="limits" title="Limits">
        <Table
          head={["Setting", "Range", "Default"]}
          rows={[
            ["Reward per participant", "up to 50 USDC", "5 USDC"],
            ["Participants per study", "up to 200", "set in the draft"],
            ["Rewards per wallet", "1 per study", "enforced on chain"],
            ["Cohort size (analysis)", "1 to 25 wallets", "none"],
          ]}
        />
      </Section>

      <Section id="where" title="Where the money sits">
        <ul>
          <li>
            <strong>Vault, free balance</strong>: what you deposited and have not reserved. You can withdraw it.
          </li>
          <li>
            <strong>Study account</strong>: the reserved budget of one study. Only the verifier can allocate from it,
            the fixed reward at a time, to an eligible wallet that completed the interview.
          </li>
          <li>
            <strong>Allocated reward</strong>: locked for one wallet. Anyone can pay it out; neither the sponsor nor the
            verifier can take it back.
          </li>
        </ul>
        <Note title="Devnet only">
          Rewards settle in Circle&apos;s devnet test USDC. No real money moves. See{" "}
          <Link href="/docs/protocol/escrow">Escrow program</Link> for the accounts and instructions.
        </Note>
      </Section>
    </DocPage>
  );
}
