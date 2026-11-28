# Study market — design

Date: 2026-11-28
Status: draft, waiting for owner approval
Area: `apps/web` (sponsor console wizard, `/join`, research API)

## Intent

Most people who reach Polliny want to earn, not to run a study. Today a participant can only
start a study from an invite link that a sponsor shared with their own community. Someone who
lands on `/join` without a link has nothing to do except try the demo study. That wastes the
larger half of the traffic.

A sponsor can now choose to list a study on a public market. Participants browse open studies on
`/join`, check their wallet once, and see which studies they qualify for. Invite links keep working
for every study.

Eligibility does not get weaker. It is already decided by the participant's wallet history
(`checkWalletEligibility`), not by who holds the link. A link only distributes the study; listing
it distributes it wider.

## Goals

- A sponsor picks **Public** (listed on the market) or **Invite-only** (link only) when publishing,
  and can change it later.
- `/join` lists every study that is Public, Live and has places left. A visitor sees the list
  without connecting a wallet.
- One "Check my wallet" action tells the visitor, per listed study, whether they qualify and why
  not. Connect only, no signature.
- A listed study's Start button goes to the existing `/s/<id>` flow, unchanged.

## Non-goals

- Participant accounts, a "My rewards" page or reward history (option B, later).
- Any change to the `/s/<id>` flow: consent, challenge signature, verify, interview, claim.
- Search, filters, categories or sorting beyond "qualifying first".
- Notifications when a new study opens.

## Anti-goals (a failure even if it works)

- An Invite-only study appears on the market (`/join`) or in the market API.
- The public ledger offers a way into an Invite-only study without its link.
- A full, closed or draft study is listed, or shows a Start button that leads to a dead end.
- The wallet check signs anything, writes to the database, or stores the wallet.
- Vendor names (Claude, ElevenLabs, Anthropic) appear in any new UI copy.
- One visitor can make the server scan wallets without limit.

## Constraints

- UI copy rules: plain words, sentence case, "AI interviewer" is fine, no vendor names.
- Spacing scale 4 8 12 16 24 32 40 96; type sizes 30 24 20 16 14 12; colours from tokens only.
- Landing CSS lives in `app/(landing)/landing.css` under `pl-`; console CSS under `cv-`.
- Pollen marks only the primary action, the current step and money in flight.
- Every screen checked at 1440 and 375.
- `eslint .`, `tsc --noEmit` and `vitest run` clean; no new lint warnings.
- Browser checks mock `window.fetch`; no writes to the real database and no signed transactions.

## Approaches considered

1. **Market on `/join`, browse first, one batched wallet check (chosen).** The list renders on the
   server for everyone. "Check my wallet" scans the wallet once across all listed studies and
   scores each study from that one scan. Works for newcomers, is indexable, and costs one scan per
   check.
2. **Check per study.** Each card has its own "Am I eligible?" button that runs the existing
   per-study check. Simple, but N scans for N studies, slow, and the visitor clicks N times.
   Rejected.
3. **Wallet first.** Connect before seeing anything, then show only matching studies. Empty and
   unexplained for a new visitor, and nothing for search engines. Rejected.
4. **Sign before checking.** Reuse the challenge signature as a gate. A signature proves nothing the
   public wallet history does not already show. Rejected.
5. **Everything public, no opt-out**, or **an anonymised listing**. The first breaks sponsor
   confidentiality; the second makes cards too vague to choose from. Rejected; the owner chose
   Public / Invite-only.

## The design

### Data

- Migration `supabase/migrations/0008_research_visibility.sql`:
  `alter table public.research_campaigns add column visibility text not null default 'invite'
  check (visibility in ('public', 'invite'));` plus a partial index for the market query on
  `(published_at desc) where status = 'live' and visibility = 'public'`.
- Existing studies become `invite`, so nothing that exists today shows up on the market by itself.
- `Campaign` (in `lib/research/contract.ts`) gains `visibility: "public" | "invite"`; `toCampaign`
  in `lib/research/store.ts` maps it; `CampaignInsert` takes it optionally.

### Sponsor side

- **Wizard step 4, Fund and publish** (`app/research/[id]/fund/FundStudy.tsx`): above the Publish
  button, a two-option choice:
  - **Public** — "Listed on Polliny’s study market. Anyone whose wallet matches can join."
  - **Invite-only** — "Only people with your study link can find it."
  The stored value is the single source: `insertCampaign` writes `visibility: 'public'` for every
  new draft (the DB default stays `'invite'` only so old rows migrate as Invite-only). Step 4
  starts from the stored value, so a draft made before this change shows Invite-only and the
  sponsor can switch it. The choice is sent with the publish call:
  `POST /api/research/campaigns/:id/publish` with body `{ visibility }`. A missing body keeps the
  stored value.
- **After publishing**, the study's Setup tab (`app/research/[id]/setup/Setup.tsx`, shown for
  published studies only) shows the current visibility with a "Change" control; the rest of Setup
  stays read-only ("Fixed at publish"). It calls a new
  `PATCH /api/research/campaigns/:id/visibility { visibility }`, owner only (same
  `requireOwnedCampaign` guard as the other routes). Allowed while the study is live; 409 once
  closed. Drafts change visibility only in step 4.
- The Overview's invite card keeps showing the link for both kinds. For a Public study it adds one
  line: "Also listed on the study market."
- Studies home (`StudiesHome.tsx`) shows a small "Public" or "Invite-only" tag on each live row.

### Market list (`/join`)

- Server-rendered in `app/(landing)/join/page.tsx` (already Suspense + `connection()`).
- New store function `listMarketCampaigns(limit = 50)`: status `live`, visibility `public`,
  newest `published_at` first. Then drop studies with no places left, using the same
  `slotsTaken(sessions, now)` count the public study route uses. Live already implies funded:
  publish refuses until the whole budget is reserved on chain.
- New public route `GET /api/research/market` returns the same list as JSON for the client
  (after a check, and for a "Refresh" after a study fills up). No auth; cached for 30 s.
- Each card (`MarketCard`) shows:
  - study title and the app it is about (`eligibility.programLabel`);
  - reward: "5.00 test USDC";
  - time: "About N min" from `completion.minDurationSecs` (rounded up to whole minutes);
  - who can join, in plain words, built from the rules: e.g. "Used Jupiter at least 3 times,
    not in the last 30 days", or "Open to any wallet" when both minimums are 0;
  - places: "12 of 20 places left";
  - **Start** → `/s/<id>`.
- The demo study keeps its own card above the list when it is not already a public study.
- The invite-link field stays below the list, relabelled "Have a study link?", for Invite-only
  studies.
- Empty market: "No open studies right now. New ones appear here as projects publish them." plus
  the demo card and the invite field.
- Page copy that says "Studies are invite-only" (in `JoinStudy.tsx` and the `STEPS` on `/join`)
  changes to describe the market. The landing `#join` section links to `/join` instead of
  carrying its own copy of the list.

### "Check my wallet"

- One button above the list. If no wallet extension: "Install Phantom". If not connected:
  "Check my wallet" connects, then checks. No signature.
- `POST /api/research/market/match { wallet }` → `{ results: { [studyId]: { eligible: boolean,
  reasons: string[] } }, scannedTxs }`.
- Server: load the listed studies plus the demo study when it is live and shown on the page
  (`DEMO_STUDY_ID`), take the union of their `eligibility.programIds`, scan the
  wallet **once** with `scanLimit = max(scanLimit)` over those studies (capped at
  `MAX_SCAN_LIMIT`), counting interactions and last-interaction time **per program**. For each
  study, build its `WalletActivity` from the programs it targets and run the existing
  `checkEligibility(activity, rules)`. Studies open to any wallet skip the scan.
- This needs a scan variant: `scanWalletPrograms(connection, wallet, { programIds, scanLimit })`
  in `lib/research/analytics.ts` returning per-program counts and last times, and a helper that
  folds a subset of programs into a `WalletActivity`. `scanWallet` stays as is for the `/s/<id>`
  flow.
- Rate limit: 5 checks per requester IP per 10 minutes, in memory. The unsigned wallet input is not a quota key.
  (single instance today). Over the limit → 429 "Too many checks. Try again in a few minutes."
- Nothing is stored. The result lives in the page's state only.
- UI after a check:
  - qualifying cards move to the top with a "You qualify" tag (pollen is not used; it stays on
    Start);
  - other cards show "Not eligible" and the first reason in plain words, muted;
  - a line above the list: "Checked DxPe…vNjf · 3 of 7 studies match. Check another wallet".
    "Check another wallet" disconnects and asks the wallet extension to connect again; there is
    no field to paste an address, so the route only ever scans the connected wallet the page
    sends (it still trusts the client, so the IP limit is the real limit).
- The `/s/<id>` flow still runs its own check after signing. The market check is a preview, not a
  pass.

### Public ledger

The ledger (`/ledger`, the landing's ledger section, `GET /api/research/ledger`) keeps showing
every study as it does today, Invite-only ones included: the owner wants payouts to stay fully
visible. What changes is how an Invite-only study is presented:

- its featured-study card (`LedgerView.tsx`, `Site.tsx`) carries a **Private** tag;
- the link into the study (`/s/<id>`) is replaced by the muted line "Private study. Join with
  the link from the project.";
- `buildPublicLedger()` returns `visibility` with the study so the UI can do this, and omits
  nothing else;
- totals (live studies, paid count, paid USDC) keep counting every study.

A Public study's card keeps its link and adds nothing.

### Errors

- Market list fails to load: the existing pattern, "Couldn’t load open studies." plus the hint
  and "Try again"; the invite field and demo card still render.
- Check fails (RPC slow or down): "Couldn’t read your wallet history. The server or the network is
  slow to answer. Try again in a minute." Cards stay unmarked.
- A study fills between listing and Start: `/s/<id>` already says the study is full.

## Decided by the owner

- Public / Invite-only is the sponsor's choice, made at publish.
- Browse first, then "Check my wallet" (no wallet needed to see the list).
- Earners are the main audience; the market must not limit them.
- The public ledger does not hide Invite-only studies; it shows them as private.

## My calls (owner can override)

- Default choice for a new study is **Public** (written on insert); existing studies migrate as
  **Invite-only**; step 4 starts from the stored value.
- Visibility can be changed after publishing, from Setup, while the study is live.
- "Check my wallet" also scores the demo card.
- "Check another wallet" reconnects; no pasted addresses.
- "Shown as private" on the ledger means: title and payouts stay visible, a Private tag is
  added and the join link is removed.
- No signature for the wallet check.
- Card copy, empty-state copy and error copy above.
- Rate limit numbers and in-memory limiter.
- Market capped at 50 studies; no pagination yet.

## Left to the builder

- Exact component split inside `app/(landing)/` (e.g. `Market.tsx`, `MarketCard.tsx`).
- How the per-program scan shares code with `scanWallet`.
- Test layout, following the existing route tests (`test/research-routes.test.ts`, mocked store).
