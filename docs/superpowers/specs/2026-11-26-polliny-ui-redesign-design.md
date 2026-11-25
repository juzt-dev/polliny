# Polliny UI redesign — "Live ledger"

Status: draft for owner approval. Builds on the Task 12 pages (`/demo`, `/dashboard/*`).

## Intent and why

The current UI has the right content but reads like a document: a navy box, static numbers, every
section the same weight. Judges and the demo video need to *feel* that money is moving on chain
right now. The owner pointed at pay.sh, crossmint.com and helius.dev and picked direction A.

What those references share, and what we take:

- Show the product working, not a description of it (Crossmint's agent chat card, pay.sh's endpoint card).
- A live counter and a live event stream (Helius: "Streamed events 921,069,418" + rolling feed).
- Small mono uppercase eyebrows over each section, one accent colour, hairline grids, lots of air.
- Near-black canvas with a single warm accent (pay.sh, Helius).

## Goals

1. `/demo` becomes the landing + live view in one page (`/` keeps redirecting to it). A judge
   understands the product in 10 seconds and sees real devnet money state within 20.
2. Every number and event on screen is real devnet data or is visibly labelled "Example".
3. Looks sharp in a 1080p screen recording.
4. `/dashboard/*` adopts the same design system, calmer (no animation beyond status changes).

## Non-goals

- No new data sources or API changes: reuse `/api/demo` and the existing dashboard routes.
- No light mode, no 3D/WebGL, no marketing pages beyond `/demo`.
- No change to business logic in components.

## Anti-goals (a failure even if it works)

- Fake numbers that look real.
- Motion that makes text hard to read on video, or ignores `prefers-reduced-motion`.
- A redesign that slips the 29 Nov submission: if time runs short, `/demo` ships first and the
  dashboard keeps its current layout with only the new tokens.

## Approaches considered

- **A — Live ledger (chosen by owner):** dark, pollen-yellow accent, hero is the money flow
  running, Helius-style live event feed. Best on video, fits Solana ecosystem look.
- B — Fintech light (Crossmint-like): friendlier for merchants, weaker on video.
- C — Split (dark landing + light dashboard): best looking, roughly double the work; too risky
  before the deadline.

## Design system (my calls — correct me while reading)

- Canvas `#0B0B0C`; surface `#141416`; raised `#1B1B1E`; hairline `#26262A`.
- Text `#EDEDED` / secondary `#9A9AA0` / muted `#6B6B72`.
- Accent "pollen" `#F5B83D` (one accent; used for LOCK, primary CTA, live dot).
- Status: RELEASE `#3DD6A0` (green), CANCEL `#F0727A` (coral), UNFUNDED `#9A9AA0` (grey).
- Type: keep the fonts already loaded in `app/layout.tsx` — Bricolage Grotesque (display headlines),
  Public Sans (body), JetBrains Mono (numbers, addresses, eyebrows, feed rows). Big numbers use
  tabular figures.
- Eyebrows: mono, 11–12 px, uppercase, letter-spaced, accent dot for "live".
- Layout: 1200 px max, 12-column grid, hairline dividers instead of card shadows; 8 px radius on
  controls, 12 px on panels. Works at phone width (16 px gutter).
- Motion: number count-up on change, new feed rows slide in, countdown bars shrink. All off under
  `prefers-reduced-motion`.

## `/demo` page, top to bottom

1. **Top bar** — Polliny wordmark, "Devnet" pill, links: How it works · Connect agent · Shop dashboard.
2. **Hero** — left: eyebrow "● Live on Solana devnet", headline "AI agents sell. Shops pay only
   when it sells.", one-line sub, CTAs "Connect your agent" (accent) and "Open shop dashboard".
   Right: **flow card** — the latest real commission walking through
   Recommended → Paid → Locked (countdown bar) → Released, each step with its Explorer link. With no
   commissions yet, the card plays a scripted sample clearly tagged "Example flow".
3. **Counter strip** (Helius-style) — USDC in vault (free), USDC locked, USDC paid to agents,
   orders locked. Mono, large, count-up.
4. **Live feed** — rows `LOCK · order … · 3.00 USDC · 1:48 left`, `RELEASE → 8gYD…8B1L · 2.94`,
   `CANCEL · refund 5.00`, newest on top, 5 s polling, Explorer link per row, empty state invites
   the visitor to connect an agent.
5. **What agents can recommend** — product grid (image, title, price, commission %).
6. **Track record** — refund rate, unfunded orders, etc. (the on-chain reputation counters).
7. **Connect your agent** — terminal-style block with the Claude Desktop config + copy button,
   3 short steps, faucet note.
8. **Why the money sits on chain** — 3 columns on a hairline grid.
9. **Footer** — disclosure string, program and shop addresses (Explorer), "devnet, no real money".

## Dashboard

Same tokens. Left sidebar (Connect · Products · Budget · Commissions), content on surface panels,
tables with hairline rows, status pills in the status colours, Phantom button in the top bar.

## Build order and check-in

1. Tokens + shared components (eyebrow, stat, status pill, feed row, panel).
2. `/demo` hero + counters + feed → **owner looks at it in the browser before the rest is built.**
3. Rest of `/demo`, then dashboard.

## Left to the builder

Exact spacing, icon choice (one outline icon set), animation timings, copy polish within the
structure above.
