import type { Metadata } from "next";
import { PROGRAM_ID } from "@polliny/chain";
import Link from "next/link";
import { C, Code, DocPage, Note, Section, Table } from "../../parts";

export const metadata: Metadata = {
  title: "Escrow program",
  description: "The Anchor program on Solana devnet that reserves study budgets and pays exact USDC rewards.",
};

const SEEDS = `config       = ["config"]
reward vault = ["shop", sponsor wallet]
vault USDC   = ["vault", reward vault]           # token account
study        = ["study", reward vault, study_id] # study_id: 16 bytes
participant  = ["agent", participant wallet]
reward       = ["commission", reward vault, reward_ref]

reward_ref   = sha256("research" || study || participant wallet)`;

export default function Escrow() {
  const programId = PROGRAM_ID.toBase58();
  return (
    <DocPage
      href="/docs/protocol/escrow"
      title="Escrow program"
      lead="An Anchor program on Solana devnet holds every study's reward budget. It fixes the reward and the participant count, allows one reward per wallet per study, and pays the participant the exact amount."
      summary={[
        <>
          Program <C>{programId}</C> on devnet.
        </>,
        <>The sponsor reserves the whole budget before the study opens. The verifier can only allocate the fixed reward from it.</>,
        <>Anyone can pay out an allocated reward. No instruction takes it back.</>,
        <>Some seed strings date from the program&apos;s earlier pilot; they are kept so existing addresses stay valid.</>,
      ]}
      toc={[
        { id: "accounts", label: "Accounts" },
        { id: "instructions", label: "Instructions" },
        { id: "seeds", label: "Addresses and seeds" },
        { id: "invariants", label: "What the program guarantees" },
        { id: "verify", label: "Check it yourself" },
      ]}
    >
      <Section id="accounts" title="Accounts">
        <Table
          head={["Account", "Holds"]}
          rows={[
            [<C key="a">Config</C>, "Admin, verifier key (attestor), fee in bps, treasury, USDC mint."],
            [<C key="b">RewardVault</C>, "The sponsor's USDC vault with free and locked balances."],
            [<C key="c">Study</C>, "Reward, grossed-up amount, fee snapshot, max rewards, allocated count, reserved budget, closed flag."],
            [<C key="d">Participant</C>, "A wallet registered to receive rewards."],
            [<C key="e">Reward</C>, "One allocated reward for one wallet in one study."],
          ]}
        />
      </Section>

      <Section id="instructions" title="Instructions">
        <Table
          head={["Instruction", "Signer", "Does"]}
          rows={[
            [<C key="a">open_reward_vault</C>, "sponsor", "Opens the sponsor's reward vault and its USDC token account."],
            [<C key="b">deposit</C>, "sponsor", "Moves USDC from the sponsor's wallet into the vault's free balance."],
            [<C key="c">withdraw</C>, "sponsor", "Takes USDC back, from the free balance only."],
            [<C key="d">create_study</C>, "sponsor", "Moves participants × gross reward from free balance into the study. Stores the fee."],
            [<C key="e">register_participant</C>, "participant", "Registers the wallet, once, so it can receive rewards."],
            [<C key="f">allocate_reward</C>, "verifier", "Locks exactly the study's gross reward for one wallet. Takes no amount."],
            [<C key="g">pay_reward</C>, "anyone", "Pays the reward to the participant and the fee to the treasury."],
            [<C key="h">close_study</C>, "sponsor", "Returns the unallocated budget to the free balance. Allocated rewards still pay."],
          ]}
        />
      </Section>

      <Section id="seeds" title="Addresses and seeds">
        <Code title="program-derived addresses" code={SEEDS} />
        <p>
          The program recomputes <C>reward_ref</C> from the study and the wallet, so the verifier cannot invent one, and
          the reward account is seeded by it, so a second allocation for the same pair fails on chain.
        </p>
      </Section>

      <Section id="invariants" title="What the program guarantees">
        <ul>
          <li>
            <C>create_study</C> fails unless the vault&apos;s free balance covers the whole budget, and only the
            vault&apos;s owner can call it.
          </li>
          <li>Free and locked balances plus every study&apos;s reserved budget add up to the vault&apos;s token balance.</li>
          <li>One reward per wallet per study. A made-up or foreign reference fails with <C>InvalidRewardRef</C>.</li>
          <li>
            A full study (<C>StudyFull</C>) or a closed one (<C>StudyClosed</C>) allocates nothing more. Only the verifier
            allocates, and only to a registered wallet.
          </li>
          <li>A fee change after <C>create_study</C> does not change that study&apos;s rewards.</li>
          <li>No instruction cancels an allocated reward, and <C>withdraw</C> reads only the free balance.</li>
        </ul>
        <Note title="Not trustless">
          The program limits what the verifier key can do, but the verifier still decides that an interview met the
          criteria. See <Link href="/docs/protocol/trust">Trust and privacy</Link> for the full boundary.
        </Note>
      </Section>

      <Section id="verify" title="Check it yourself">
        <p>
          Every vault, study account and payout is public.{" "}
          <a href={`https://explorer.solana.com/address/${programId}?cluster=devnet`} target="_blank" rel="noreferrer">
            Open the program on Solana Explorer
          </a>
          . The program tests run with <C>anchor build &amp;&amp; cargo test -p polliny --test research</C>.
        </p>
      </Section>
    </DocPage>
  );
}
