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

## 10. Contract verification
Test that study budgets, payout amounts and one reward per wallet are enforced
by the program itself, not just by the app.

## 11. Product vision
Polliny becomes an autonomous research and customer intelligence infrastructure for the on-chain economy.
Blockchain knows what users do.
AI discovers why.
Polliny rewards them for sharing their experience.

---

The sections above are the product brief. The sections below record how the
code on branch `feat/polliny-research` stands against it.

## Research escrow

The Solana program reserves rewards in a sponsor-funded vault. Each study
sets a fixed reward, a fee and a maximum number of participants.
`allocate_reward` can only allocate from that study; `pay_reward` sends the
fixed payout to the registered wallet. The backend verifier is the key
stored in `Config.attestor`.

## Security and trust, checked against the code

| Requirement (section 9) | Status |
|---|---|
| Human approval before funding | Met. Claude only drafts a study. The sponsor edits it, deposits from their own wallet, reserves the study budget on chain and publishes it. `POST /api/research/campaigns/:id/publish` returns 402 until the study account holds the draft's exact reward and participant count. |
| Signing credentials and API keys server-side | Met. The verifier key and the Anthropic and ElevenLabs keys are read only on the server. Sponsors and participants sign in their own wallets. |
| Budgets and reward limits on chain | Met. `create_study` moves the whole budget (participants times the grossed-up reward) into the study account. `allocate_reward` locks exactly the study's amount and stops at the participant count. |
| Prevent duplicate claims | Met. The program checks the reward reference against the study and the wallet, and the reward account is seeded by it, so a second allocation for the same wallet and study fails on chain. `research_rewards` is also unique on `(campaign_id, wallet)`. |
| Authenticated, idempotent completion events | Met. `POST /api/webhooks/elevenlabs` checks the HMAC signature and its timestamp, dedupes on the signed body and completes only the session bound to that conversation. |
| No transcripts or personal data on chain | Met. The chain holds the wallet, the amount and a 32-byte hash. Transcripts stay in Supabase. |
| Consent before collecting data | Met. `POST /api/research/participants/verify` returns 400 without `consent: true` and stores the consent version. |
| Wallet ownership is not unique identity | Stated in the README. The only Sybil limit is one reward per wallet per study. |
| AI cannot deny rewards | Met. A reward needs the published completion check (ElevenLabs status `done`, a minimum duration, a minimum number of participant turns) and a relevance review. On the first claim Claude checks only whether the answers address the study, never their sentiment. An off-topic verdict, or a check that could not run, holds the reward (`409 under_review`) until a person at the sponsor approves or rejects it in the study page (`POST /api/research/campaigns/:id/sessions/:sessionId/review`). Claude never refuses a reward and never reaches the settlement code. |

## Gaps vs brief

Gaps 1, 2 and 9 closed with the study upgrade; they stay listed so the
history reads. The open items each need a decision before work starts.

1. **Per-study budget on chain. Closed.** Each study has its own account and
   reserved budget. Before the upgrade, one vault per sponsor capped the
   sponsor's total and the per-study cap lived off chain.
2. **Per-reward limit on chain. Closed in source.** `allocate_reward` takes
   no amount and cannot allocate out of a vault's free balance. The devnet
   program must be upgraded to disable the retired instructions.
3. **$3 platform fee per completed interview.** The program takes 2%
   (`Config.fee_bps = 200`) at payout. Each reward is grossed up so the
   participant receives the exact reward and the sponsor pays the fee. A flat
   fee needs a program change or billing outside the chain.
4. **Publicly verifiable reward budgets. Partly closed.** The landing page
   links the featured study's account and shows its unallocated budget, read
   from devnet. Studies other than the featured one are not listed.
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
9. **Fee drift. Closed.** `create_study` stores the fee, and every reward of
   the study pays at that fee, whatever `Config.fee_bps` says later.
10. **No close flow in the app.** `close_study` returns a study's unallocated
    budget to the vault, but the sponsor console has no button for it yet.
    `apps/web/scripts/close-study.ts` closes studies from the command line.

## Contract invariants for research rewards

`programs/polliny/tests/research.rs` exercises the program's study funding,
allocation and immediate payout in LiteSVM. Run it with
`anchor build && cargo test -p polliny --test research`.

The tests show these properties:

- A 5 USDC reward at 200 bps reserves 5,102,040 units per participant. The
  payout sends the participant exactly 5,000,000 units and the treasury
  102,040 units, with no wait.
- `create_study` fails unless the vault's free balance covers the whole
  budget, and only the vault's owner can call it.
- The vault's free and locked balances plus every study's reserved budget add
  up to the vault's token balance.
- A wallet gets one reward per study. A second allocation fails with "already
  in use". A made-up reference or another wallet's reference fails with
  `InvalidRewardRef`.
- A full study (`StudyFull`) and a closed study (`StudyClosed`) allocate
  nothing more. Only the verifier allocates, and only to a registered wallet.
- A fee change after `create_study` does not change the reward.
- There is no instruction to cancel an allocation, and the sponsor cannot
  withdraw funds backing it (`InsufficientFreeBalance`).
- `close_study` returns the unallocated budget to the vault's free balance.
  Rewards allocated before the close still pay out.
