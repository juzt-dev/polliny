# Polliny Research: pivot audit (2026-11-28)

This file records the engineering audit made during the pivot, against the
first research brief. The current brief, the security checklist and the open
gaps live in [docs/product/polliny.md](../product/polliny.md). In code, the
program's affiliate names map to research names in `apps/web/lib/escrow.ts`.

Branch `feat/polliny-research`, cut from `a75a105` (= `feat/polliny-mvp` head,
also on `origin`). The affiliate product stays intact on `feat/polliny-mvp`.
On 2026-11-28 the owner chose to remove it from this branch entirely: its
pages (`/dashboard`, `/r/:token`), APIs (shop, Shopify, agents, links,
products, demo), `lib/shopify`, the shop/agent stores and the `polliny-mcp`
package are gone here. The program, `@polliny/chain` and the DB migrations
0001/0002 are kept (the program is unchanged; the migrations already ran on
the shared local database and are not dropped).

## Audit: what was reused

| Existing piece | Reuse in research |
|---|---|
| Anchor program `97tN…Rq4B` (devnet, Config fee 200 bps, attestor `Ag4P…gUX`) | **Unchanged, not upgraded.** Shop vault = sponsor's research budget (hold 0). Commission PDA seeded by `sha256("research:{campaign}:{wallet}")` = one reward per wallet per campaign, enforced on chain. `lock_commission` (attestor-only) = allocation after verified completion; `release` = payout. |
| `@polliny/chain` ix builders, PDAs | Wrapped under research names in `apps/web/lib/escrow.ts` (`allocateIx`, `payOutIx`, `openVaultIx`, `depositIx`, `registerParticipantIx`). |
| Key parsing, chain error classification (now `lib/verifier.ts`) | `parseSecretKey`, `classifyChainError` (idempotent "already in use"). |
| `lib/chain.ts` devnet-checked connection, shop/balance reads | Funding status, vault ledger. |
| Wallet-signature session (was `/api/shop/session`) | Sponsor sign-in, now `/api/research/session`. |
| `verifyWalletSignature` (ed25519) | Participant ownership proof. |
| Wallet Standard client, `sendInstructions` | Sponsor funding and participant `register_agent` in the browser. |
| Supabase (RLS deny-all, service key server-side) | New tables in migration `0003_research.sql`. |

Not carried over: Shopify, discount codes, product search, MCP (all removed from this branch).

The landing (`/`) shows a public, read-only research ledger
(`GET /api/research/ledger`): the featured study's sponsor vault read from
devnet, its rewards (short wallet, amount, lock/release tx) and totals. It
exposes no transcripts, participant ids or full wallet addresses, and shows a
labeled empty state when no study is published.

## Assumptions in the brief that were challenged

1. **"Participant receives the disclosed amount"** vs. the program's 2% fee
   deducted at `release`. Resolved without a program change: the backend locks
   a grossed-up amount (`grossForPayout`), so the participant receives exactly
   the reward and the 2% platform fee is paid by the sponsor's vault, shown
   separately in the builder and ledger. Unit-tested for many fee/reward pairs;
   verified on devnet (participant delta exactly 1.00 USDC).
2. **Per-campaign on-chain budget caps.** The deployed program has one vault per
   sponsor wallet, not per campaign. On chain: total budget (vault balance),
   recipient binding, verifier-only allocation, one claim per (campaign, wallet).
   Off chain: per-campaign slot cap (atomic Postgres reservation) and a
   publish guard requiring the vault to cover every open slot of all the
   sponsor's live studies. A per-campaign vault needs a program upgrade (P1).
3. **Unfunded locks.** The program records an underfunded lock as `Unfunded`
   instead of failing, which would burn the wallet's one reward reference. The
   claim path checks the vault balance first and refuses with 402.
4. **"Real historical snapshot" for the signal.** Whole-DEX analytics need an
   indexer. The MVP signal is a sponsor-supplied wallet cohort (Bring Your Own
   Community) scanned over public mainnet RPC: deterministic, sourced (network,
   RPC host, program ids, scan window, time) and labeled as a bounded scan.
5. **Participants need SOL** to create their on-chain Agent account
   (`register_agent` must be signed and paid by the wallet). Devnet only: a
   capped SOL top-up from the verifier for wallets with a passed interview.
6. **Webhooks on localhost.** ElevenLabs cannot reach a dev machine, so the
   server can also pull the conversation from the ElevenLabs API with its own
   key. Same checks as the webhook; the browser's "ended" event is never used.
7. **Dynamic variables are client-carried.** They shape only the participant's
   own interview; the reward depends on the server-side completion check and
   the relevance review of the stored transcript, never on client data.

## Trust boundary

Not trustless. The backend verifier (`Config.attestor`) decides that an
interview completed (objective criteria published before participation:
ElevenLabs status `done`, minimum duration, minimum participant turns). It can
only allocate from the sponsor's vault to the verified wallet, at the
campaign's fixed amount, once per wallet per campaign. Claude and ElevenLabs
never sign or authorize transfers; transcripts never reach the settlement code.

## What runs (vertical slice)

Detect → Investigate → Interview → Reward → Understand, as endpoints:

- `POST /api/research/analyze` → cohort snapshot (mainnet, read-only).
- `POST /api/research/campaigns/generate` → Claude (structured output) proposal, clamped server-side.
- `PATCH /api/research/campaigns/:id`, `GET …/funding`, `POST …/publish` (402 when underfunded).
- `/s/:id`: consent → signed challenge (single use, bound to domain/study/wallet/expiry) → on-chain eligibility.
- `POST /api/research/interviews` → atomic slot reservation + ElevenLabs signed URL; `…/bind`; `…/sync`.
- `POST /api/webhooks/elevenlabs` → HMAC (`t.body`, SHA-256, 30 min), dedupe, bound-session-only.
- `POST /api/research/rewards/claim` → relevance review (Claude, topic only) → lock + release on devnet; off-topic or unchecked → 409 `under_review`; duplicate → 409 with the on-chain record.
- `POST /api/research/campaigns/:id/sessions/:sessionId/review` → the sponsor approves or rejects a flagged interview.
- `GET|POST /api/research/campaigns/:id/report` → ledger + Claude insights with quotes verified verbatim against the transcript.

## Verified

- `apps/web/scripts/research-e2e.ts` against the local stack and devnet
  (2026-11-28): sponsor sign-in, mainnet cohort scan, funding (create_shop hold 0,
  deposit), publish, challenge/verify (replay → 401), claim before completion → 403,
  signed webhook → completed, forged webhook → 401, registration top-up,
  lock + release (participant +1.000000 USDC exactly), second claim → 409,
  underfunded publish → 402. The interview itself and the Claude proposal were
  **simulated** in that run (no ElevenLabs or Anthropic key on this machine).
  Devnet transactions from that run:
  - lock: `3QmWMM7jeWshCcw2ah7w18ssiKnJUan7eYCqfGnP9cwV1mP3s2nuArDggYMuW1bkSLVuQ4tbN2fvoCSMn81iodus`
  - release: `4XacnXcrCufzbdMNVZHiQDXk2BpfxZRZ2uVA6afrTER3vGLyFhDvkHhdZRebi4715PfKAK4XewJwbK4eBJGJ5yNV`
  - duplicate claim rejected against Commission PDA `8w97xoGbPcDhi461VsNXvT3ZevaHXfddetdZQHfmYoU1`
- `supabase/migrations/0003_research.sql` applied to the local stack; the slot
  reservation was checked in a rolled-back transaction (reuse, full → error,
  expired reservation frees the slot).

## Not done / next

- Live ElevenLabs call and live Claude calls (need keys; see `docs/research/elevenlabs-agent.md`).
- Deployment (Railway/Vercel + hosted Supabase), public repo, video, submission.
- The gaps against the current brief: see "Gaps vs brief" in
  [docs/product/polliny.md](../product/polliny.md).
