# Study market Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sponsors choose Public or Invite-only; `/join` lists open public studies and checks a connected wallet against all of them in one scan; the public ledger tags Invite-only studies as private.

**Architecture:** One `visibility` column on `research_campaigns`. A pure market module (`lib/research/market.ts`) turns campaigns into cards and scores one per-program wallet scan against many studies. Two public routes (`GET /api/research/market`, `POST /api/research/market/match`) feed a client `Market` component on `/join`; the list is also rendered on the server.

**Tech Stack:** Next 16 app router (cacheComponents, `connection()` + Suspense), TypeScript, Supabase Postgres, `@solana/web3.js`, vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-study-market-design.md`

All paths below are relative to `apps/web/` unless they start with `docs/`.

## Global Constraints

- Everything in the repo (code, comments, copy, docs) is English.
- File edits only through the editor tools (no `sed -i`, `cat >`, scripted writes). Never `git checkout`/`reset`/`stash` in this shared tree.
- **No commits.** The owner approves and commits; each task ends with checks, not a commit.
- UI copy: plain words, sentence case; "AI interviewer" is fine; never Claude, ElevenLabs or Anthropic.
- Spacing scale 4 8 12 16 24 32 40 96; type sizes 30 24 20 16 14 12; colours from tokens only.
- Landing CSS in `app/(landing)/landing.css` with the `pl-` prefix; console CSS in `app/research/console.css` with the `cv-` prefix; for list padding use `.pl .x` / `.cv .x` (base `.pl ol, .pl ul { padding: 0 }` wins otherwise).
- Pollen marks only the primary action, the current step and money in flight. "You qualify" is not pollen.
- Every changed screen checked at 1440 and 375 in a new browser tab (close it after); mock `window.fetch`; no real DB writes; no signed transactions. Dev wallet: `WalletFixtureProvider` via `NEXT_PUBLIC_CONSOLE_FIXTURE_WALLET`.
- `npx eslint .`, `npx tsc --noEmit` (ignore errors inside `.next/`), `npx vitest run` all clean; warning count must not grow.
- Invite-only studies never appear on `/join` or in either market API response.
- The wallet check signs nothing, writes nothing, stores nothing.
- Rate limit: 5 checks per 10 minutes per requester IP → 429 `"Too many checks. Try again in a few minutes."`
- Market capped at 50 studies, newest `published_at` first.

## Review Focus

1. A study fills up or closes between page render and the check → match route must ignore studies that are no longer listed instead of erroring (Task 5 test `match skips studies that left the market`).
2. Wallet history read fails (RPC down) → every result is `eligible: false` with the read-error reason, response 200, UI shows the check error line, cards stay unmarked (Task 4 test `scan error marks every study not eligible`; Task 6 UI handles `error` field).
3. Studies open to any wallet must not trigger an RPC scan when they are the only listed studies (Task 5 test `skips the scan when every study is open to any wallet`).
4. Invalid wallet string in the match body → 400 `"invalid wallet"`, no scan, no rate-limit token spent (Task 5 test).
5. An old draft (created before the migration) reaches step 4 → shows Invite-only selected; publishing without touching it keeps `invite` (Task 2 test `publish without a body keeps the stored visibility`).

---

### Task 1: Visibility in the data layer

**Files:**
- Create: `supabase/migrations/0008_research_visibility.sql`
- Modify: `lib/research/contract.ts` (`Campaign`, new `StudyVisibility`)
- Modify: `lib/research/store.ts` (`CampaignRow`, `toCampaign`, `CampaignInsert`, two new functions)
- Modify: `app/api/research/campaigns/generate/route.ts:30` (insert)
- Test: `test/research-routes.test.ts`

**Interfaces:**
- Produces:
  - `export type StudyVisibility = "public" | "invite"` and `Campaign.visibility: StudyVisibility` in `contract.ts`.
  - `CampaignInsert.visibility?: StudyVisibility`.
  - `setCampaignVisibility(id: string, visibility: StudyVisibility): Promise<Campaign | null>` — updates only rows with status `draft` or `live`; returns null otherwise.
  - `listMarketCampaigns(limit = 50): Promise<Campaign[]>` — status `live`, visibility `public`, `published_at desc`, `limit`.

- [ ] **Step 1: Write the migration**

```sql
alter table public.research_campaigns
  add column visibility text not null default 'invite'
  check (visibility in ('public', 'invite'));

create index research_campaigns_market_idx
  on public.research_campaigns (published_at desc)
  where status = 'live' and visibility = 'public';
```
Header comment: existing studies become Invite-only; new drafts are written as Public by the app.

- [ ] **Step 2: Write the failing test** in `test/research-routes.test.ts` (store is already mocked there; add `insertCampaign` to the mock if absent):

```ts
it("new drafts are saved as public", async () => {
  // call POST /api/research/campaigns/generate with the fixtures the file already uses for it
  expect(store.insertCampaign).toHaveBeenCalledWith(expect.objectContaining({ visibility: "public" }));
});
```
If the generate route has no existing test harness, put the assertion in a new `test/market.test.ts` mocking `@/lib/research/store`, `@/lib/research/drafting` and the sponsor session the route needs.

- [ ] **Step 3: Run it to see it fail** — `npx vitest run test/research-routes.test.ts -t "new drafts"` → FAIL (no `visibility` key).

- [ ] **Step 4: Implement** the contract type, row mapping (`visibility: r.visibility === "public" ? "public" : "invite"`), optional insert field, the two store functions, and `visibility: "public"` in the generate route's `insertCampaign` call. Add `visibility` to every `Campaign` fixture the tests build (tsc will list them).

- [ ] **Step 5: Run checks** — `npx vitest run` PASS; `npx tsc --noEmit` clean.

---

### Task 2: Sponsor API — publish with visibility, change visibility

**Files:**
- Modify: `app/api/research/campaigns/[id]/publish/route.ts`
- Create: `app/api/research/campaigns/[id]/visibility/route.ts`
- Modify: `lib/research/store.ts` (`publishCampaign` takes visibility)
- Test: `test/research-routes.test.ts` (or `test/market.test.ts`)

**Interfaces:**
- Consumes: Task 1 `StudyVisibility`, `setCampaignVisibility`.
- Produces:
  - `publishCampaign(id: string, visibility?: StudyVisibility): Promise<Campaign | null>` — sets `visibility` in the same update only when given.
  - `POST /api/research/campaigns/:id/publish` body `{ visibility?: "public" | "invite" }`; any other value → 400 `"invalid visibility"`; missing/empty body keeps the stored value.
  - `PATCH /api/research/campaigns/:id/visibility` body `{ visibility }` → 200 `Campaign`; owner only via `requireOwnedCampaign`; 400 invalid value; 409 `"study is closed"` when status `closed`; 409 `"publish the study first"` when status `draft` (drafts change it in step 4).

- [ ] **Step 1: Write failing tests**

```ts
it("publish stores the chosen visibility", ...)          // body {visibility:"invite"} → publishCampaign(id, "invite")
it("publish without a body keeps the stored visibility", ...) // publishCampaign called with (id, undefined)
it("publish rejects an unknown visibility", ...)          // body {visibility:"secret"} → 400
it("visibility change needs the owner", ...)              // no session → 401
it("visibility change is refused once closed", ...)       // status closed → 409
it("visibility change on a live study", ...)              // → 200, setCampaignVisibility(id, "public")
```
Mock `fundingStatus` ready as the existing publish tests do.

- [ ] **Step 2: Run** `npx vitest run -t "visibility"` → FAIL.
- [ ] **Step 3: Implement** both routes. Read the body with `request.json().catch(() => ({}))`. Use `noStore` headers and `internalError("research/visibility", err)` like sibling routes.
- [ ] **Step 4: Run** the same tests → PASS; full `npx vitest run` PASS.

---

### Task 3: Sponsor UI — choose and show visibility

**Files:**
- Modify: `app/research/[id]/fund/FundStudy.tsx` (choice above Publish)
- Modify: `app/research/[id]/setup/Setup.tsx` (Visibility row with Change)
- Modify: `app/research/[id]/Overview.tsx` (`InviteCard` extra line)
- Modify: `app/research/StudiesHome.tsx` (tag on live rows)
- Modify: `app/research/console.css`

**Interfaces:**
- Consumes: Task 2 routes; `researchApi` from `lib/client/researchSponsor` as FundStudy already uses it.

- [ ] **Step 1: FundStudy.** A radio group (fieldset + legend "Who can find this study"), initial value `campaign.visibility`, two options with exact copy:
  - **Public** — "Listed on Polliny’s study market. Anyone whose wallet matches can join."
  - **Invite-only** — "Only people with your study link can find it."
  `publish()` sends `{ visibility }` as the POST body. Choice disabled while publishing. Selected option uses the existing selected-card style in `console.css` (no pollen).
- [ ] **Step 2: Setup.** New row "Visibility": current value ("Public, listed on the study market" / "Invite-only, link only") and a `cv-quiet` "Change" button that toggles to the other value via `PATCH …/visibility`, shows "Saving…", then the new value; errors through `ErrorNote`. Shown only when `campaign.status === "live"`; closed shows the value without the button. Other rows keep "Fixed at publish".
- [ ] **Step 3: Overview.** In `InviteCard`, when the study is Public add `<p className="cv-p muted">Also listed on the study market.</p>` under the link.
- [ ] **Step 4: StudiesHome.** Live rows get a tag `Public` or `Invite-only` using the existing neutral tag class.
- [ ] **Step 5: Browser check** at 1440 and 375 with fetch mocked: step 4 (both choices, publish body carries the value), Setup change (success and 409 error), Overview line, Studies tag. `npx eslint .`, `npx tsc --noEmit`, `npx vitest run` clean.

---

### Task 4: Per-program scan and market scoring (pure)

**Files:**
- Modify: `lib/research/analytics.ts`
- Create: `lib/research/market.ts`
- Modify: `lib/research/contract.ts` (types below)
- Test: `test/market.test.ts`

**Interfaces:**
- Produces in `analytics.ts`:
  - `export type ProgramScan = { wallet: string; scannedTxs: number; oldestScannedAt: string | null; historyComplete: boolean; perProgram: Record<string, { count: number; lastTs: number | null }>; error?: string }`
  - `scanWalletPrograms(rpc: ActivityRpc, wallet: PublicKey, opts: ScanOptions): Promise<ProgramScan>` — same fetching as `scanWallet` (one `getSignaturesForAddress`, `mapLimit` concurrency 4, failed txs skipped), but a transaction counts once for **each** target program among its account keys. Errors are caught into `error` like `scanWallet`.
  - `activityFor(scan: ProgramScan, programIds: string[], now: number): WalletActivity` — sums counts over `programIds`, takes the max `lastTs`, fills `daysSinceLast` with the same `DAY_MS` floor as `scanWallet`, copies `error`. A transaction touching two of the study's programs counts twice here; accept it (spec: preview, `/s/<id>` re-checks).
  `scanWallet` is unchanged.
- Produces in `contract.ts`:
  - `export type MarketStudy = { id: string; title: string; programLabel: string; rewardUnits: string; minutes: number; rule: string; anyWallet: boolean; slotsLeft: number; maxParticipants: number }`
  - `export type MarketMatch = { results: Record<string, { eligible: boolean; reasons: string[] }>; scannedTxs: number; error?: string }`
- Produces in `market.ts` (no `server-only`, pure):
  - `ruleText(e: EligibilityRules): string`
  - `toMarketStudy(c: Campaign, slotsLeft: number): MarketStudy`
  - `scoreMarket(scan: ProgramScan | null, studies: Campaign[], now: number): MarketMatch` — `scan` null means nothing needed scanning.
  - `scanPlan(studies: Campaign[]): { programIds: string[]; scanLimit: number } | null` — union of `programIds` of studies that are not open to any wallet; `scanLimit` = max of their `eligibility.scanLimit`, capped at `MAX_SCAN_LIMIT`; null when none need a scan.

Exact copy for `ruleText` (label = `programLabel`):
- both minimums 0 → `"Open to any wallet"`
- interactions > 0 and inactive days > 0 → `"Used {label} at least {n} time(s), not in the last {d} days"` (write `time` when n = 1, else `times`)
- only interactions → `"Used {label} at least {n} time(s)"`
- only inactive days → `"Has not used {label} in the last {d} days"`

`minutes` = `Math.max(1, Math.ceil(completion.minDurationSecs / 60))`. `anyWallet` = both minimums 0.

- [ ] **Step 1: Write failing tests** with a fake `ActivityRpc` (two signatures; tx A touches programs P1 and P2, tx B touches P1; blockTimes known):

```ts
it("counts each target program a transaction touches", async () => {
  const scan = await scanWalletPrograms(rpc, wallet, { programIds: ["P1", "P2"], scanLimit: 10, now });
  expect(scan.perProgram.P1.count).toBe(2);
  expect(scan.perProgram.P2.count).toBe(1);
});
it("activityFor folds only the study's programs", () => {
  expect(activityFor(scan, ["P2"], now).interactionCount).toBe(1);
});
it("scan error marks every study not eligible", () => {
  const m = scoreMarket({ ...scan, error: "rpc down" }, [studyA, studyB], now);
  expect(Object.values(m.results).every((r) => !r.eligible)).toBe(true);
});
it("open-to-any-wallet studies qualify without a scan", () => {
  expect(scoreMarket(null, [openStudy], now).results[openStudy.id].eligible).toBe(true);
});
it("scanPlan unions programs and caps the limit", () => {
  expect(scanPlan([studyA, studyB])).toEqual({ programIds: ["P1", "P2"], scanLimit: 100 }); // limits 40 and 500
});
it("ruleText", () => {
  expect(ruleText(rules(3, 30))).toBe("Used Jupiter at least 3 times, not in the last 30 days");
  expect(ruleText(rules(1, 0))).toBe("Used Jupiter at least 1 time");
  expect(ruleText(rules(0, 14))).toBe("Has not used Jupiter in the last 14 days");
  expect(ruleText(rules(0, 0))).toBe("Open to any wallet");
});
it("toMarketStudy rounds the call up to whole minutes", () => {
  expect(toMarketStudy(withDuration(90), 4).minutes).toBe(2);
});
```

- [ ] **Step 2: Run** `npx vitest run test/market.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `scoreMarket` uses `checkEligibility(activityFor(...), study.eligibility)`; studies with `anyWallet` get `{ eligible: true, reasons: [] }`; `scannedTxs` from the scan or 0; copy `scan.error` into `MarketMatch.error`.
- [ ] **Step 4: Run** → PASS.

---

### Task 5: Market routes and rate limit

**Files:**
- Create: `lib/research/rateLimit.ts`
- Create: `lib/research/marketData.ts` (`import "server-only"`; keeps `market.ts` pure)
- Create: `app/api/research/market/route.ts`
- Create: `app/api/research/market/match/route.ts`
- Modify: `lib/research/service.ts` (export `analyticsSource` if not exported)
- Test: `test/market.test.ts`

**Interfaces:**
- Consumes: Task 1 `listMarketCampaigns`, `getCampaign`; Task 4 everything; `slotsTaken`, `listCampaignSessions`.
- Produces:
  - `allow(key: string, now: number, opts?: { max: number; windowMs: number }): boolean` in `rateLimit.ts`; defaults `{ max: 5, windowMs: 600_000 }`; sliding window over timestamps in a module `Map`; export `resetRateLimits()` for tests.
  - `loadMarket(now: number): Promise<{ studies: MarketStudy[]; campaigns: Campaign[] }>` in `marketData.ts` — `listMarketCampaigns(50)`, drop those with no places left.
  - `GET /api/research/market` → `{ studies: MarketStudy[] }`, header `cache-control: public, max-age=30`.
  - `POST /api/research/market/match` body `{ wallet: string }` → `MarketMatch`. Studies scored = `loadMarket` campaigns plus the demo study (`process.env.DEMO_STUDY_ID`) when it is live and has places left. IP = first entry of `x-forwarded-for`, else `"unknown"`. Order: validate wallet (`new PublicKey`, 400 `"invalid wallet"`) → `allow("ip:"+ip)` and `allow("wallet:"+addr)` (either false → 429 with the exact copy) → `scanPlan` → `scanWalletPrograms` only when the plan is not null → `scoreMarket`. Response `noStore`.

- [ ] **Step 1: Write failing tests** (mock `@/lib/research/store` and `scanWalletPrograms`):

```ts
it("lists only public live studies with places left", ...)     // full study dropped; GET returns 1 study
it("never returns invite-only studies", ...)                    // listMarketCampaigns mock filters by visibility; assert route output ids
it("match scores market studies and the demo study", ...)
it("match skips studies that left the market", ...)            // listMarketCampaigns returns [] after render → results {}
it("skips the scan when every study is open to any wallet", ...) // scanWalletPrograms not called
it("rejects an invalid wallet without spending a check", ...)   // 400, then 5 valid calls still allowed
it("limits checks per IP", ...)                                 // 6th call from same IP → 429 "Too many checks. Try again in a few minutes."
it("does not let another requester spend a wallet owner's allowance", ...)
```
Call `resetRateLimits()` in `beforeEach`.

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the limiter, loader and two routes (`internalError("research/market", err)` on throw).
- [ ] **Step 4: Run** `npx vitest run` → PASS; `npx tsc --noEmit` clean.

---

### Task 6: `/join` market UI

**Files:**
- Create: `app/(landing)/Market.tsx` (client: list, check, sort)
- Create: `app/(landing)/MarketCard.tsx`
- Modify: `app/(landing)/join/page.tsx` (server-load the list)
- Modify: `app/(landing)/JoinStudy.tsx` (copy; invite field relabelled; link to `/join` on the home variant)
- Modify: `app/(landing)/landing.css`

**Interfaces:**
- Consumes: Task 5 `loadMarket`, routes; `WalletProvider` / `WalletFixtureProvider` / `useWallet` from `lib/client/wallet.tsx` (wrap `Market` the way `ConsoleShell` does, fixture in development only); `DemoStudy` from `lib/research/demo.ts`; `usdc` from `lib/format`.
- Produces: `Market({ initial, demo }: { initial: MarketStudy[] | null; demo: DemoStudy | null })`, `MarketCard({ study, match }: { study: MarketStudy; match?: { eligible: boolean; reasons: string[] } })`.

Exact copy:
- Section h2: "Open studies"
- Check button: "Check my wallet"; no wallet extension → "Install Phantom" linking to `https://phantom.com/download`; while running → "Checking your wallet…"
- After check: "Checked {shortAddr} · {k} of {n} studies match." + `cv`-free quiet button "Check another wallet" (calls `wallet.disconnect()` then `wallet.connect()` then checks)
- Card: reward "{usdc} test USDC"; time "About {minutes} min"; rule line `study.rule`; places "{slotsLeft} of {maxParticipants} places left"; "Start" → `/s/{id}` (`pl-btn pl-btn--primary`)
- Tags: "You qualify" (neutral success tag, not pollen); "Not eligible" + first reason, muted
- Empty: "No open studies right now. New ones appear here as projects publish them."
- List load error: "Couldn’t load open studies." + hint + "Try again" (re-GET)
- Check error (`match.error` set, or fetch failed): "Couldn’t read your wallet history. The server or the network is slow to answer. Try again in a minute."
- 429: show the server message.
- Invite field label: "Have a study link?"
- `JoinStudy` intro paragraph: "Projects list their studies here, or share a private link with their community. You sign with your wallet, talk with an AI interviewer for a few minutes and get paid in USDC on devnet."
- `/join` `STEPS[0]`: `{ title: "Pick a study", body: "Browse open studies and check which ones your wallet qualifies for. Or open a link a project sent you." }`
- Home `#join` section (non-page variant) adds a secondary link "Browse open studies" → `/join`.

Layout: on `/join`, order is the existing intro card (h1), then "Open studies" with the check bar, then the demo card when the demo is not in the list (scored by the check like any card), then the cards (grid: 3 columns ≥1024, 2 ≥640, 1 below, gap 16), then the invite field, then "How it works". The check only connects the wallet; it never asks for a signature. After a check, qualifying cards first, original order kept within each group.

- [ ] **Step 1:** Server-render the list in `join/page.tsx` (`LiveJoin` awaits `connection()`, then `loadMarket(Date.now())` and `readDemoStudy()` in parallel; a thrown load passes `initial = null` so the client shows the load error with Try again).
- [ ] **Step 2:** Build `MarketCard`, `Market`, CSS.
- [ ] **Step 3: Browser check** at 1440 and 375, `window.fetch` mocked for `/api/research/market` and `/match`: list, empty, load error + retry, check success (sorted, tags), check error, 429, "Check another wallet". Home `#join` link. No console errors.
- [ ] **Step 4:** `npx eslint .`, `npx tsc --noEmit`, `npx vitest run` clean (update `test/demo-study.test.ts` or design-system tests if copy assertions change).

---

### Task 7: Public ledger shows Invite-only as private

**Files:**
- Modify: `lib/research/contract.ts` (`PublicLedger.study.visibility: StudyVisibility`)
- Modify: `lib/research/ledger.ts` (`buildPublicLedger` copies `campaign.visibility`)
- Modify: `app/(landing)/LedgerView.tsx:74-110` (`StudyBlock`)
- Modify: landing ledger block in `app/(landing)/Site.tsx` if it renders the study link
- Test: `test/research-ledger.test.ts`

- [ ] **Step 1: Write failing test**

```ts
it("carries the featured study's visibility", async () => {
  // featuredCampaign mock returns a campaign with visibility "invite"
  expect((await buildPublicLedger()).study?.visibility).toBe("invite");
});
```
- [ ] **Step 2: Run** `npx vitest run test/research-ledger.test.ts` → FAIL.
- [ ] **Step 3: Implement.** In `StudyBlock`, an Invite-only study gets a `Private` tag beside its title, and the `/s/{id}` link is replaced by `<p className="t-small muted">Private study. Join with the link from the project.</p>`. Public studies unchanged. Totals unchanged.
- [ ] **Step 4: Run** → PASS. Browser check `/ledger` and the landing ledger at 1440 and 375 with the ledger fetch mocked both ways.

---

### Task 8: Whole-branch check

- [ ] **Step 1:** `npx eslint .` (warning count ≤ before), `npx tsc --noEmit`, `npx vitest run` — all clean.
- [ ] **Step 2:** `grep -rniE "claude|elevenlabs|anthropic" app/(landing)/Market*.tsx app/(landing)/join app/research` returns nothing new in UI strings.
- [ ] **Step 3:** One end-to-end pass in the browser with fetch mocked: sponsor publishes Public → `/join` lists it → check marks it → Start opens `/s/<id>`; switch to Invite-only in Setup → it leaves the mocked market and the ledger shows it as Private.
- [ ] **Step 4:** Report to the owner: files changed, the migration to apply (`0008_research_visibility.sql`, not applied by us), anything unverified. No commit.
