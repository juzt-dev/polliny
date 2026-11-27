# Polliny — Autonomous On-chain Research Agent
**Website:** polliny.xyz
**Tagline:** Don't just track wallets. Understand the people behind them.
**Positioning:** The autonomous customer intelligence agent for on-chain businesses.

## 1. Problem
Blockchain analytics tells businesses what users do, but not why they do it.
Web3 businesses can track transactions, active wallets, retention, and protocol interactions. However, understanding why users leave, abandon transactions, or switch to competitors still requires manual research.
Traditional user research is slow, expensive, and vulnerable to inaccurate participant screening.

## 2. Solution
Polliny is an autonomous AI research platform that transforms on-chain behavior into actionable human insights.
It detects behavioral anomalies, identifies eligible wallet holders, generates research campaigns, conducts personalized AI voice interviews, analyzes feedback, and distributes USDC rewards through programmable Solana smart contracts.

## 3. Core workflow
**Detect → Investigate → Interview → Reward → Understand**
1. Detect unusual behavioral patterns from on-chain data.
2. Claude identifies relevant user segments and proposes a research campaign.
3. The business approves the campaign and funds its USDC reward pool.
4. Participants connect their wallets and verify their eligibility using historical on-chain activity.
5. ElevenLabs conducts contextual voice interviews with dynamic follow-up questions.
6. Eligible participants receive USDC after completing the interview and satisfying the published requirements.
7. Claude analyzes transcripts, identifies pain points, and generates actionable product recommendations.

## 4. Target customers
- Solana protocols and DeFi platforms.
- Crypto wallets.
- Web3 applications.
- Blockchain gaming companies.
- Product managers and UX researchers working in Web3.
- Crypto-native startups.
The initial business model is Bring Your Own Community. Businesses recruit participants from their existing communities, avoiding the need to build a two-sided marketplace at launch.

## 5. Core technologies
| Technology | Responsibility |
|---|---|
| Solana | On-chain behavioral verification, campaign escrow, USDC settlement, duplicate claim prevention |
| ElevenLabs | Real-time conversational voice interviews and contextual follow-up questions |
| Claude | Behavioral analysis, campaign generation, transcript analysis, research insights |
| Supabase | Authentication, campaign management, transcripts, participant data, realtime dashboards |
| Next.js | Web application and user interfaces |

## 6. Competitive differentiation
Existing competitors include Despark, Formo, BlockSurvey, Listen Labs, Outset, and QSTN.
Polliny's proposed differentiation is the complete autonomous research lifecycle:
- Proactive research triggered by on-chain behavioral anomalies.
- Participant eligibility based on verified wallet activity.
- Personalized interviews grounded in transaction history.
- Publicly verifiable research reward budgets.
- Programmable stablecoin incentives.
- Evidence-backed product recommendations.
Polliny is not another survey builder. It is a research agent that connects quantitative blockchain data with qualitative human feedback.

## 7. Business model
- Pay-per-completed-interview.
- Monthly subscriptions for ongoing research and monitoring.
- Research campaign management fees.
- Advanced behavioral segmentation and analytics.
- Enterprise API access.
Initial pricing hypothesis: $3 platform fee per completed interview, excluding participant rewards.

## 8. Hackathon MVP
Build one complete, functional research workflow:
- On-chain behavioral analysis.
- AI-generated research campaigns.
- Wallet-based eligibility verification.
- USDC campaign funding on Solana devnet.
- ElevenLabs contextual voice interviews.
- Post-interview transcript processing.
- Claude-generated research insights.
- On-chain reward settlement.
- Duplicate reward claim prevention.
- Live research dashboard.
Prioritize a reliable end-to-end demonstration over feature breadth.

## 9. Security and trust
- Require human approval before funding campaigns.
- Keep signing credentials and API keys server-side.
- Enforce campaign budgets and reward limits on-chain.
- Prevent duplicate claims.
- Use authenticated, idempotent completion events.
- Never store interview transcripts or personal information on-chain.
- Obtain participant consent before collecting wallet and interview data.
- Do not treat wallet ownership as proof of unique human identity.
- Do not let AI arbitrarily deny rewards based on negative feedback.

## 10. Migration from the existing Polliny codebase
Preserve the original affiliate implementation in a separate Git branch.
Reuse existing components where appropriate:
- Solana program and client.
- USDC escrow and vault infrastructure.
- Settlement and claim mechanisms.
- Webhook processing.
- Idempotency and duplicate-event protection.
- Supabase infrastructure.
- Authentication and API architecture.
- Dashboard components and design system.
Remove Shopify and affiliate-specific features from the new MVP's critical path.
Review and test all smart contract invariants before adapting commission settlement into research reward settlement.

## 11. Product vision
Polliny becomes an autonomous research and customer intelligence infrastructure for the on-chain economy.
Blockchain knows what users do.
AI discovers why.
Polliny rewards them for sharing their experience.

---

The sections above are the product brief. The sections below record how the
code on branch `feat/polliny-research` stands against it.

## History

Polliny started as an affiliate network: AI agents earned USDC commissions on
Shopify orders. The escrow program in `programs/polliny` comes from that pilot.
It runs unchanged on devnet as program
`97tN7SVTjskDDehMgZWFC2VVN9uRvVH1XC7HT7cbRq4B`, so its accounts keep their
affiliate names. `apps/web/lib/escrow.ts` is the one module that maps those
names to the research model:

| Program name | Research name |
|---|---|
| `Shop` account and its token vault | sponsor reward vault |
| `Commission` account | reward |
| `order_ref` seed | reward reference, `sha256("research:{study}:{wallet}")` |
| `lock_commission` | allocate a reward |
| `release` | pay out a reward |
| `Agent` account | registered participant wallet |
| `Config.attestor` | verifier key |

The affiliate product lives on branch `feat/polliny-mvp`. Its tables stay in
migrations `0001_init.sql` and `0002_search.sql` because those migrations
already ran on the shared local database.

## Security and trust, checked against the code

| Requirement (section 9) | Status |
|---|---|
| Human approval before funding | Met. Claude only drafts a study. The sponsor edits it, deposits from their own wallet and publishes it. `POST /api/research/campaigns/:id/publish` returns 402 while the vault cannot cover every open slot. |
| Signing credentials and API keys server-side | Met. The verifier key and the Anthropic and ElevenLabs keys are read only on the server. Sponsors and participants sign in their own wallets. |
| Budgets and reward limits on chain | Partly met. See gaps 1 and 2. |
| Prevent duplicate claims | Met. The reward account is seeded by the reward reference, so a second allocation for the same wallet and study fails on chain. `research_rewards` is also unique on `(campaign_id, wallet)`. |
| Authenticated, idempotent completion events | Met. `POST /api/webhooks/elevenlabs` checks the HMAC signature and its timestamp, dedupes on the signed body and completes only the session bound to that conversation. |
| No transcripts or personal data on chain | Met. The chain holds the wallet, the amount and a 32-byte hash. Transcripts stay in Supabase. |
| Consent before collecting data | Met. `POST /api/research/participants/verify` returns 400 without `consent: true` and stores the consent version. |
| Wallet ownership is not unique identity | Stated in the README. The only Sybil limit is one reward per wallet per study. |
| AI cannot deny rewards | Met. A reward depends only on the published completion check: ElevenLabs status `done`, a minimum duration and a minimum number of participant turns. Claude never reaches the settlement code. |

## Gaps vs brief

Nothing in this list is built. Each item needs a decision before work starts.

1. **Per-study budget on chain.** The program has one vault per sponsor
   wallet. On chain, the vault balance caps the sponsor's total spend across
   studies. The per-study cap (slots times reward) is enforced off chain by an
   atomic Postgres slot reservation and the publish guard. A vault per study
   needs a program upgrade.
2. **Per-reward limit on chain.** `lock_commission` takes the amount from the
   verifier. The program does not know the study's reward, so the verifier key
   can allocate any amount up to the vault's free balance to any registered
   wallet. The backend always sends the study's fixed amount.
3. **$3 platform fee per completed interview.** The program takes 2%
   (`Config.fee_bps = 200`) at payout. The backend locks a grossed-up amount so
   the participant receives the exact reward and the sponsor pays the fee. A
   flat fee needs a program change or billing outside the chain.
4. **Publicly verifiable reward budgets.** The landing page reads the featured
   study's vault, rewards and transaction signatures from devnet. Because the
   vault belongs to the sponsor, the public can verify the sponsor's budget,
   not one study's budget.
5. **Detect.** The MVP scans a wallet cohort that the sponsor supplies (Bring
   Your Own Community) over public mainnet RPC and computes deterministic
   metrics. It does not watch a protocol for anomalies by itself. That needs an
   indexer.
6. **Supabase realtime.** The sponsor console and the landing page poll every
   5 seconds.
7. **Supabase Auth.** Sponsors sign in with a wallet signature that sets an
   HMAC session cookie. Participants sign a single-use challenge.
8. **Business model.** Subscriptions, campaign management fees, segmentation
   and the enterprise API (section 7) are not built.
9. **Fee drift.** A study stores its grossed-up amount when it is created. The
   program reads `Config.fee_bps` again at allocation. If the program admin
   changes the fee in between, the participant receives a different amount
   than the study promised.

## Contract invariants for research rewards

Section 10 asks for a review of the program before commission settlement
becomes reward settlement. `programs/polliny/tests/research.rs` drives the
program the way the backend does: a vault with hold 0, a grossed-up allocation
signed by the verifier, then a payout in the same slot. Run it with
`anchor build && cargo test -p polliny --test research`.

All eight tests pass on 2026-11-28 in LiteSVM, against the program source that
is deployed on devnet. They show these properties:

- A 5 USDC reward locked as 5,102,040 units pays the participant exactly
  5,000,000 units and the treasury 102,040 units, with no wait.
- The vault's free and locked balances always add up to its token balance.
- A wallet gets one reward per study. A second allocation fails with "already
  in use", and a second payout fails with `NotLocked`. The same wallet can
  still take part in another study.
- A payout goes only to the wallet named at allocation (`ConstraintAddress`).
- With hold 0, the verifier cannot cancel an allocated reward
  (`HoldWindowPassed`). Allocation is final.
- The sponsor cannot withdraw an allocated reward
  (`InsufficientFreeBalance`).
- An underfunded allocation is stored as `Unfunded`, cannot be paid and blocks
  the same wallet and study for good. The backend therefore checks the vault
  first and answers 402.

Two tests record gaps 2 and 9 instead of guarding against them: one
allocation can take the whole free balance, and a fee change between publish
and allocation changes the payout (4,948,979 units at 300 bps).
