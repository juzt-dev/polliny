import type { Metadata } from "next";
import { C, Code, DocPage, Note, Section, Table } from "../../parts";

export const metadata: Metadata = {
  title: "Run locally",
  description: "Run the Polliny web app, database and tests on your machine against Solana devnet.",
};

const INSTALL = `pnpm install
cd apps/web && supabase start && supabase migration up --local
cp .env.example .env.local   # then fill it in
pnpm dev`;

const E2E = `cd apps/web
node --import tsx scripts/research-e2e.ts`;

const TESTS = `pnpm --filter web test
pnpm --filter web lint
anchor build && cargo test -p polliny`;

export default function RunLocally() {
  return (
    <DocPage
      href="/docs/developers/local"
      title="Run locally"
      lead="The repository is a pnpm workspace: the Next.js app in apps/web, the chain client in packages/chain and the Anchor program in programs/polliny."
      summary={[
        <>Requirements: Node 22, pnpm 10, Docker (for the local database) and a devnet wallet in your browser.</>,
        <>Wallet history is read from mainnet over a public RPC; rewards settle on devnet.</>,
        <>An end-to-end script drives the whole loop without a browser.</>,
      ]}
      toc={[
        { id: "setup", label: "Set up" },
        { id: "env", label: "Environment" },
        { id: "e2e", label: "End-to-end check" },
        { id: "tests", label: "Tests" },
        { id: "layout", label: "Repository layout" },
      ]}
    >
      <Section id="setup" title="Set up">
        <Code title="terminal" code={INSTALL} />
        <p>
          Then open <C>/research</C>, sign in with the sponsor wallet, analyze a cohort, generate the study, fund it,
          publish it and open the participant link <C>/s/:id</C>.
        </p>
      </Section>

      <Section id="env" title="Environment">
        <p>
          <C>apps/web/.env.example</C> lists every variable with a comment on where it comes from. <C>supabase status</C>{" "}
          prints the local database keys. Two rules matter:
        </p>
        <ul>
          <li>
            <C>ATTESTOR_SECRET_KEY</C> must be the key stored in the program&apos;s on-chain <C>Config.attestor</C>; it
            is the verifier that allocates rewards.
          </li>
          <li>All keys stay on the server. Sponsors and participants only ever sign in their own wallets.</li>
        </ul>
        <Note title="Voice agent">
          The voice interviewer needs an agent configured with the voice provider. The setup steps are in the
          repository under <C>docs/research</C>.
        </Note>
      </Section>

      <Section id="e2e" title="End-to-end check">
        <p>
          <C>scripts/research-e2e.ts</C> runs the loop against a running app, the local database and devnet. Without the
          voice and AI keys it simulates the call and the proposal and labels them as simulated. Load the app&apos;s env
          plus <C>BASE_URL</C>, <C>SPONSOR_KEYPAIR</C> and <C>PARTICIPANT_KEYPAIR</C>; <C>E2E_REWARD_USD</C> lowers the
          reward (default 1).
        </p>
        <Code title="terminal" code={E2E} />
      </Section>

      <Section id="tests" title="Tests">
        <Code title="terminal" code={TESTS} />
        <p>
          <C>programs/polliny/tests/research.rs</C> drives the program the way the backend does: reserve a study,
          allocate, pay out, close.
        </p>
      </Section>

      <Section id="layout" title="Repository layout">
        <Table
          head={["Path", "Holds"]}
          rows={[
            [<C key="a">programs/polliny</C>, "Anchor escrow program (devnet)."],
            [<C key="b">packages/chain</C>, "Chain client: IDL, PDAs, instruction builders."],
            [<C key="c">apps/web/lib/escrow.ts</C>, "Maps program names to research names."],
            [<C key="d">apps/web/lib/research</C>, "Research backend: analytics, drafting, settlement, store."],
            [<C key="e">apps/web/app/api/research</C>, "The API routes."],
            [<C key="f">apps/web/styles</C>, "Design system. Read styles/README.md before adding a page."],
            [<C key="g">apps/web/supabase/migrations</C>, "Database schema."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
