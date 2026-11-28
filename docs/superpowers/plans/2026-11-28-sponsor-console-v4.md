# Sponsor console v4 implementation plan

**Goal:** Build the approved sponsor console design (canvas "Sponsor console v4" plus its 18 states) in `apps/web`, and remove every vendor name (Claude, Anthropic, ElevenLabs) from the UI.

**Spec:** the Design canvas https://claude.ai/artifact/VTknVM4Sb2KFNwggGrkMkC, version 55 (`1795873743-77c3`), page "console". Its stylesheet `project/app/console.css` and the generators `console-v4.mjs` / `console-v4-states.mjs` hold the exact markup, copy and numbers.

**Architecture:** The console moves from two long pages (`/research`, `/research/[id]`) to a routed tool: a studies table, a four-step wizard, a study with four tabs, and a funds page. Its styles port 1:1 from the canvas `console.css` into `app/research/console.css` with the `cv-` prefix, imported by the research layout only. The participant portal (`/s/[id]`) keeps `ResearchShell` and `research.css`. Server additions are thin routes over existing store and chain functions.

**Tech stack:** Next 16.4 app router, React 19.3, plain CSS on `styles/tokens.css`, Supabase store, Anchor client in `@polliny/chain`.

## Global constraints

- No vendor names in UI copy, metadata or user-visible error text: say Polliny, "the interviewer", "Summary", "Findings appear after 3 completed interviews". "AI interviewer" is allowed. Server comments and env var names stay.
- Spacing scale 4 8 12 16 24 32 40 96 only; type sizes 30 24 20 16 14 12 only (canvas `console.css` header).
- Colours only from `styles/tokens.css` (rule 3 in `styles/README.md`); add a token before any new colour. The canvas uses `#ff8a8d` (error text) and `#ef5b5f24` (error wash): add them as tokens.
- Route CSS targets only its own prefix (`cv-`), never a shared or `t-*` class alone.
- Pollen marks only the primary action, the current step and money in flight.
- Every screen checked at 1440 and 375; `eslint .`, `tsc --noEmit`, `vitest run` clean, warning count not higher than before.
- No commit until the owner asks.

## Route map

| Canvas artboard | Route | Exists today |
|---|---|---|
| Sign in, Sign in wrong network | `SponsorGate` inside every `/research*` route | gate exists, restyle |
| Studies, empty, loading | `/research` | list exists, rebuild |
| New 1 Cohort, invalid lines | `/research/new` | form on `/research`, move |
| New 2 Signal, analyzing, weak | `/research/new?snapshot=<id>` | `SignalCard`, rebuild; needs `GET /api/research/snapshots/:id` |
| New 3 Draft, drafting | `/research/[id]` while draft | `CampaignBuilder`, restyle |
| New 4 Fund, signing, short | `/research/[id]/fund` while draft | `FundingPanel`, restyle |
| Study published | `/research/[id]` live with 0 interviews | new layout |
| Overview, full, closing, closed | `/research/[id]` | new layout over `Report` |
| Interviews, running, not paid, payout failed | `/research/[id]/interviews` | new; needs a sponsor sessions route |
| Findings, not ready | `/research/[id]/findings` | `InsightsView`, rebuild |
| Setup | `/research/[id]/setup` | `GuideSummary`, rebuild |
| Close dialog | dialog on any study tab | new; `closeStudyIx` exists in `lib/escrow.ts` |
| Funds, deposit, withdraw | `/research/funds` | new; `depositIx` and the program's `withdraw` exist |
| Errors (network bar, card error) | shell + each card | new |

## Slices

Each slice ends with lint, types, tests and a browser check of its screens at 1440 and 375.

1. **Foundation.** Port `console.css` to `app/research/console.css` (with the two new tokens); `ConsoleShell` (nav: Studies, Funds, Public ledger, API; Test mode pill; wallet chip; footer on top-level pages only) for `/research*`; console primitives in `components/console/` (`PageHead`, `StatusPill`, `Meter`, `Rows`, `StatBand`, `Steps`, `WizardBar`, `Note`, `Skeleton`). Vendor names out of landing, participant portal, consent (bump `CONSENT_VERSION`), metadata and user-visible API errors.
2. **Studies home.** Table with status, interviews meter, budget left, last activity; attention row for a draft that needs funding; filter and search (client-side); empty state; loading skeleton; restyled sign-in.
3. **Wizard.** Cohort with per-line validation; signal (analyzing, weak); drafting; draft review; fund and publish (waiting for wallet, not enough USDC); sticky bar.
4. **Study tabs.** Published, Overview (full, closing, closed variants), Interviews (list plus detail: checks, reward, transcript), Findings (not ready, update when new interviews finish), Setup.
5. **Funds.** Vault totals, by study, activity, deposit and withdraw dialogs.
6. **Close study.** Dialog, on-chain close signed by the sponsor, status sync on the server.
7. **Errors.** Wrong-network bar, per-card load error with retry.

## Server additions

- `GET /api/research/snapshots/:id` (owner only) over `getSnapshot`.
- `GET /api/research/campaigns/:id/interviews` (owner only): sessions with status, completion, reward, transcript, from `listCampaignSessions` and `listRewards`.
- `GET /api/research/vault` (sponsor): free and locked units from `readVault`, reserved per study.
- `POST /api/research/campaigns/:id/close`: checks the study account is closed on chain, then `setCampaignStatus(id, "closed")`.
- Client `withdrawIx` wired in `lib/escrow.ts` / `lib/client/chain.ts` from `packages/chain` `ix.ts`.

## Not in the backend today (owner decides)

- Per-interview summary on the Interviews tab: no model call produces it.
- "Close when the running interview ends": needs a server-side deferred close.
- Sponsor "Retry payout" button: payouts are claimed by the participant flow today.
- Findings updating on their own: today the sponsor presses a button.

## Review focus

- A sponsor with zero studies, and one with only closed studies.
- A cohort where every line is invalid, or the analysis call fails half way.
- Refresh on `/research/new?snapshot=<id>` and on `/research/[id]/fund` mid-signing.
- A study whose on-chain account is closed but whose row still says live (and the reverse).
- Long titles and full wallet addresses at 375 px.
