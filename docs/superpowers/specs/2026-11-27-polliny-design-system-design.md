# Polliny design system — from the landing to the whole app

Status: draft for owner approval. Follows `2026-11-26-polliny-ui-redesign-design.md`.

## Intent and why

The `/demo` landing is approved. Its look (dark canvas, one pollen accent, PP Neue Montreal,
pill buttons, hairlines instead of boxes) now lives only inside `app/demo/landing.css`, scoped
under `.pl`. The shop dashboard (`/dashboard/*`) still runs on the older light system in
`app/globals.css` (navy ink, Bricolage Grotesque + Public Sans, a different yellow), so the two
halves of the product look like two products.

The owner wants a **long-term foundation**: one design system in code that every current and
future page builds on, with the dashboard brought into it now.

## Goals

1. One set of tokens (colour, type, spacing, radius, motion) defined once for the whole app.
2. One set of shared component styles and a few React primitives that the landing and the
   dashboard both use.
3. All five dashboard pages (Overview, Connect store, Products, Budget, Commissions) and the
   dashboard shell use the system, with layouts borrowed from the landing.
4. A written reference so the next page can be built without reading `landing.css`.
5. The Polliny design system artifact on claude.ai matches the code.

## Non-goals

- No light mode (dark only, as in the previous spec).
- No change to business logic, data flow, API routes or the on-chain program.
- No new runtime dependency (no Tailwind, no component library).
- No separate `packages/ui` workspace package yet (see Approaches).
- No new pages or features in the dashboard. No in-app design-system showcase route.

## Anti-goals (a failure even if it works)

- The landing changes how it looks. It is approved; after the refactor it must match today's
  `/demo` at 1440, 1100 and 375 px.
- Dashboard flows change behaviour: a deposit, withdraw, product toggle, store connect or claim
  that worked before must work the same way.
- Two systems survive side by side (old `globals.css` classes still styling some pages).
- Motion in the dashboard that distracts from money figures. The dashboard stays calm.

## Constraints

- Next.js 16.4.6 (Turbopack, Cache Components), React 19.3. Read `node_modules/next/dist/docs/`
  before touching layout or font APIs.
- `/demo` partially prerenders; keep `Date.now()` out of render (react-hooks purity rule).
- Lint must stay at 0 warnings; `tsc`, `vitest` and `next build` must pass.
- The font files (PP Neue Montreal) are already in `app/fonts/`; their licence is personal,
  flagged separately, not solved here.
- Work happens in this worktree. Step one of the work is committing the landing's approved
  section 04 / 05 / footer changes (the five modified `app/demo/*` files only; `.claude/` and
  `apps/web/design/` are not ours and stay out), after re-checking `git status`, so the
  refactor has a clean baseline. Approving this spec approves that commit.
- Baseline screenshots are taken in example mode (local Supabase is off), which is how the
  landing renders here today.

## Approaches considered

- **A — Shared CSS layer plus thin React primitives (chosen by owner).** Move the landing's
  tokens to app-wide variables, turn its type classes and building blocks into shared class
  styles, add a handful of React wrappers for the most repeated pieces. Keeps zero new
  dependencies and builds directly on what the landing already does. Cost: nothing enforces
  correct class use except the written reference.
- B — A `packages/ui` workspace package of typed React components with CSS modules. Strictest,
  but much more work, needs package build setup, and only one app would consume it today.
  A makes a later move to B easy because tokens and styles are already in one place.
- C — Tailwind with a theme generated from the tokens. New dependency, and the just-approved
  landing would have to be rewritten.

## Decided design

### Files

| File | Holds |
|------|-------|
| `apps/web/styles/tokens.css` | `:root` custom properties: colour, type families, spacing, radius, shadow, motion. |
| `apps/web/styles/base.css` | Reset, `body`, links, focus ring, the `t-*` type classes, `pl-wrap`/`pl-sec` layout, reduced-motion rules. |
| `apps/web/styles/components.css` | Shared component classes (list below). |
| `apps/web/styles/README.md` | The written reference (tokens, type, components, do/don't, how to add a page). |
| `apps/web/app/demo/landing.css` | Only landing-specific blocks (hero shot, logo strip, ledger backdrop, compare table, developers, FAQ, closing, footer). |
| `apps/web/app/dashboard/dashboard.css` | Only dashboard-specific layout (shell, page grid, forms that exist nowhere else). |

`app/layout.tsx` imports `tokens.css`, `base.css`, `components.css`. `app/globals.css` is deleted
once nothing uses it.

### Naming

- The `pl-` prefix stays as the system namespace for **shared** classes (`pl-btn`, `pl-card`,
  `pl-tag`…), so the landing keeps its class names and its markup barely changes.
- Type classes keep their names (`t-display`, `t-title`, `t-heading`, `t-lead`, `t-body`,
  `t-small`, `t-small-strong`, `t-caption`, `t-num-xl`, `t-num-lg`, `t-code`, `t-code-small`).
- Once resets are global, the `.pl .x` double-class workaround is no longer needed for shared
  classes; single-class selectors are the rule. The `.pl` root class remains only as the
  landing page wrapper.

### Tokens (values taken from the landing as shipped)

- Colour: `--canvas #111111`, `--surface #191919`, `--shot-ground #141414`, `--ink #f5f5f5`,
  `--ink-muted #ffffff8e`, `--hairline #fcfcfc11`, `--fill-subtle #fcfcfc09`,
  `--secondary-fill #ffffff14`, `--secondary-fill-hover #ffffff24`, `--pollen #f5b83d`,
  `--pollen-soft #f5b83d38`, `--pollen-text #f5b83d`, `--on-pollen #000000`,
  `--positive #3dd68c`, `--negative #e5484d`, illustration greys `--illo-1..3`,
  `--shadow-panel`.
- Commission status mapping, defined once and used by landing and dashboard, **as the landing
  ships it today** (so `/demo` does not change): Locked → pollen, Released → ink,
  Cancelled → ink-muted, Unfunded → ink-muted. *(Builder-check call: the landing wins over the
  older spec's green/coral.)* `--positive` and `--negative` are reserved for transaction
  notices and form errors, not for commission rows.
- Type: `--font-sans` PP Neue Montreal (weights 450 regular, 550 medium), `--font-mono`
  JetBrains Mono. Bricolage Grotesque and Public Sans are removed from `app/layout.tsx`.
  Base text 16/24, letter-spacing 0.24px, tabular figures on numbers.
- Spacing: 4px base; section rhythm 96px (64px under 640px); gutter 80 / 40 (≤1200) / 16 (≤640);
  content max width 1440px.
- Radius: 1000px pills (buttons, tags), 12px cards and panels, 8px small controls, 4px chips.
- Focus: 2px pollen outline, 2px offset (replaces the old blue ring).
- Motion: `pl-row-in` and `pl-tick` keyframes stay shared; everything off under
  `prefers-reduced-motion`.

### Shared components (`components.css`)

Taken from the landing, generalised where the dashboard needs it:

- **Buttons** `pl-btn` + `--primary` / `--secondary` / `--sm` / `--xs`, plus a `disabled` and a
  busy state the dashboard forms need.
- **Text link with arrow** `pl-tlink`.
- **Card / well** `pl-card`, `pl-well`, `pl-well__top`, `pl-rows` (hairline-separated rows).
- **Section head** `pl-head` (title left, title + lead right) and the numbered `pl-head__n`.
- **Stat band** the landing's hairline grid of big numbers (`pl-band`/`pl-cell`/`pl-stats`).
- **Tags and dots** `pl-tag`, `pl-livedot`, `pl-dot--free` / `--locked`, status tags per
  commission status.
- **Meter** the vault free/locked meter.
- **Feed rows** the ledger's commission row, used by the dashboard's commission list.
- **Code card** `pl-code` with copy button.
- **Form fields (new, in landing style)** label, 48px input on `--surface`, 12px radius,
  hairline border, pollen focus, suffix input (USDC / %), hint and error text.
- **Notices** success / error / info strips for transaction results (replaces `notice-*`).
- **Nav** the landing top nav pattern, reused by the dashboard shell.

### React primitives (`apps/web/components/ui/`)

Thin wrappers only where markup repeats: `Button` (renders `Link`, `a` or `button` by props,
variant and size), `SectionHead`, `Stat`, `Field`, `Tag`, and `Logo` (moved from
`app/demo/Illustrations.tsx`; the old `components/Brand.tsx` is replaced by it). Everything
else stays as classes.

### Shared feature components

`CommissionList`, `ProductTiles`, `VaultMeter`, `Reputation`, `TxNotice`, `Addr`,
`CopyButton` are restyled onto the system. Their props and logic stay as they are.

### Dashboard

- **Shell:** the landing's nav (logo, devnet tag, tab links, "Live demo shop" link) with the
  wallet address and Sign out on the right; the active tab shows in ink with a pollen
  underline, others muted. Footer reuses the landing footer's base row.
- **Pages:** each page opens with a `SectionHead`-style title, then content on the 1440 grid.
  - Overview: setup checklist as hairline rows with status tags and small secondary buttons;
    track record as a stat band.
  - Connect store: steps as the landing's numbered setup list; fields in the new form style.
  - Products: a management list, not the landing's tiles. *(Builder-check call: a shop may
    sync 100+ products, many without images, and must see disabled ones too.)* Each product
    is a hairline row (as in `pl-rows`): small thumbnail or placeholder, title, price, what
    the agent earns per sale, and the existing "Offer to agents" control restyled as a
    switch. It is a dashboard-only component using shared classes; `ProductTiles` and the
    landing stay unchanged.
  - Budget: vault meter and balances as a stat band; deposit and withdraw as two cards with
    the new fields.
  - Commissions: track record band, then the commission list as ledger feed rows with claim
    buttons. The rows keep everything `CommissionList` shows today (agent, subtotal, hold bar,
    Release button, tx links).
  - The dashboard footer shows chain addresses from the shop `view` it already has (the
    landing's `ChainAddresses` needs `LiveProvider`, which the dashboard does not use).
- **Calm:** no row slide-in; numbers may use the `pl-tick` on change; status changes may
  animate once.
- The signed-out gate (Install Phantom / Connect wallet) uses the landing's closing-section
  layout: display title, muted second line, primary button.

### claude.ai design system

After the code is done, update the Polliny design system artifact so its tokens and component
notes match `styles/` (tokens.json, colour/type cards, and cards for the new pieces: footer,
compare table, developers setup list, form fields, notices). Read its README first and follow
its own rules. Ask the owner before publishing the update.

### Verification

- Screenshot `/demo` before the refactor at 1440, 1100 and 375 px, and compare after; no visible
  change allowed.
- Walk every dashboard page signed out and with a devnet wallet where possible; local Supabase
  is off in this environment, so note what could not be exercised.
- Lint 0 warnings, `tsc --noEmit`, `vitest run`, `next build` all pass, run without pipes.

## Left to the builder

- Exact prop APIs of the React primitives.
- Which landing rules move to `components.css` versus stay in `landing.css`, within the rule
  "shared if the dashboard uses it".
- The order of work, as long as the landing baseline is captured first and `globals.css` is
  deleted last.
