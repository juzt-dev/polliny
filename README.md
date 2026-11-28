# Polliny

**Don't just track wallets. Understand the people behind them.**

Polliny is an autonomous customer-intelligence agent for on-chain businesses.
It turns a behavioral signal on Solana into a research study, verifies
participants by their wallet's on-chain history, runs a contextual voice
interview with ElevenLabs, pays a fixed USDC reward through a Solana escrow
program, and has Claude turn the transcripts into evidence-backed findings.

> Blockchain knows what users do. AI discovers why. Polliny rewards them for sharing their experience.

Loop: **Detect → Investigate → Interview → Reward → Understand.**

The product brief, the security checklist against the code and the open gaps
are in [docs/product/polliny.md](docs/product/polliny.md).

## Hackathon status (Dev3pack)

- Behavioral data: read-only from **Solana mainnet** (public RPC by default).
- Rewards: **Solana devnet** with Circle's devnet test USDC. No real money moves.

## How it works

```
mainnet wallet history ──► deterministic cohort metrics ──► Claude study proposal
     ▲                                                            │ sponsor edits, funds vault (devnet)
     │ eligibility                                                ▼
participant ─ signs challenge ─► eligible? ─► slot reserved ─► ElevenLabs voice interview
                                                                  │ HMAC webhook / server fetch
                                                                  ▼
            Claude insights ◄── transcript      objective completion check
            (quotes verified)                         │ verifier signs
                                                      ▼
                                   allocate + pay out (devnet USDC, exact amount)
```

| Piece | Where |
|---|---|
| Escrow program (Anchor, devnet `97tN7SVTjskDDehMgZWFC2VVN9uRvVH1XC7HT7cbRq4B`) | `programs/polliny` |
| Chain client | `packages/chain` |
| Research escrow adapter | `apps/web/lib/escrow.ts` |
| Research backend | `apps/web/lib/research/*`, `apps/web/app/api/research/*`, `apps/web/app/api/webhooks/elevenlabs` |
| Research UI | `/` (landing with the live reward ledger), `/research` (sponsor console), `/research/:id` (report), `/s/:id` (participant) |
| Design system | `apps/web/styles` (read `styles/README.md` first), primitives in `apps/web/components/ui` |
| Schema | `apps/web/supabase/migrations` |

### Trust boundary (read this)

Settlement is **not trustless**. A backend verifier key (the program's
`Config.attestor`) decides that an interview met the published, objective
completion criteria (ElevenLabs status `done`, minimum duration, minimum
number of participant turns). Before paying, Claude checks only whether the
answers address the study; an off-topic interview waits for the sponsor to
approve or reject it, so Claude alone never refuses a reward (migration
`0007_research_review.sql`). The sponsor first reserves the study's whole
budget in an on-chain study account, which fixes the reward and the
participant count. After that, the verifier key can only allocate that fixed
reward from that budget, once per wallet per study: the program checks the
reward reference `sha256("research" || study account || wallet)` and the
reward account it seeds can exist only once.
Claude and ElevenLabs never sign or authorize transfers. Rewards never depend
on whether a participant's feedback is positive or negative, only on the
completion criteria and on the answers addressing the study. Wallet activity is not proof of identity or
humanity; there is no Sybil resistance beyond one reward per wallet per study.

### Existing installations

The program cleanup preserves existing account addresses and layouts. An
upgrade of the devnet program is required to disable the retired instructions.
Apply Supabase migrations `0006` and `0007` when releasing the updated web app.
`0006` renames the reward reference column without changing any reward rows.
`0007` adds the interview review column; it was first numbered `0006`, so a
database that already recorded version `0006` for it still needs
`0006_research_reward_reference.sql` applied by hand. Migration
versions `0001` and `0002` are no-ops on new databases; previously applied
schemas and data are left in place.

### Fees

The program takes a 2% platform fee at release. Polliny locks a grossed-up
amount so the participant receives exactly the advertised reward; the fee is
paid by the sponsor and shown separately.

### Privacy

Nothing but the wallet and amount goes on chain. Transcripts are stored in
Supabase (RLS deny-all, service key server-side) and sent to Claude for
analysis with the participant's consent; Polliny stores no audio. Wallet
addresses are not sent to Claude.

## Run locally

Requirements: Node 22, pnpm 10, Docker (Supabase local), a Phantom wallet on devnet.

```bash
pnpm install
```

```bash
cd apps/web && supabase start && supabase migration up --local
```

Copy `apps/web/.env.example` to `apps/web/.env.local` and fill it in
(`supabase status` prints the local keys; `ATTESTOR_SECRET_KEY` must be the
key in the on-chain `Config.attestor`). ElevenLabs setup:
[docs/research/elevenlabs-agent.md](docs/research/elevenlabs-agent.md).

```bash
cd apps/web && pnpm dev
```

Then open `/research`, sign in with the sponsor wallet, analyze a cohort,
generate the study, fund (the sponsor wallet needs devnet SOL and devnet USDC
from faucet.circle.com), publish and share `/s/:id`.

### End-to-end check without a browser

`apps/web/scripts/research-e2e.ts` drives the whole loop against a running app,
the local database and devnet (the voice call and, without an Anthropic key,
the proposal are simulated and labeled):

```bash
cd apps/web && node --import tsx scripts/research-e2e.ts
```

(with the app's env loaded plus `BASE_URL`, `SPONSOR_KEYPAIR`, `PARTICIPANT_KEYPAIR`;
`E2E_REWARD_USD` lowers the reward, default 1).

A study that will not finish keeps its reserved budget until it is closed.
There is no button for that yet; close it from the command line:

```bash
cd apps/web && SPONSOR_KEYPAIR=~/.config/solana/<sponsor>.json node --import tsx scripts/close-study.ts <campaignId>
```

## Tests

```bash
pnpm --filter web test
```

```bash
pnpm --filter web lint
```

```bash
anchor build && cargo test -p polliny
```

`programs/polliny/tests/research.rs` checks the program the way the research
backend uses it (reserve a study, allocate, pay out, close).

## Docs

- [Product brief, security checklist and gaps](docs/product/polliny.md)
- [ElevenLabs agent setup](docs/research/elevenlabs-agent.md)

## License

MIT
