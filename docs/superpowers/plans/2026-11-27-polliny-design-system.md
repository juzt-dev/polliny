# Polliny Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lift the approved `/demo` landing style into one app-wide design system (tokens, base, shared components, a few React primitives) and move all of `/dashboard/*` onto it, then delete the old light `globals.css`.

**Architecture:** Plain CSS layer in `apps/web/styles/` (tokens → base → components), imported by the root layout; `landing.css` and a new `dashboard.css` keep only page-specific blocks. The `.pl` class stays the design-system root scope (landing wrapper today, dashboard wrapper from Task 5, `<body>` at the end) so the landing's existing selectors and specificity survive unchanged. A development-only fixture route renders the signed-in dashboard without a wallet or database so every page can be checked in the browser.

**Tech Stack:** Next.js 16.4.6 (App Router, Turbopack, Cache Components), React 19.3, TypeScript, plain CSS, Vitest 3 (node environment), pnpm workspace.

**Spec:** `docs/superpowers/specs/2026-11-27-polliny-design-system-design.md`

## Global Constraints

- All paths are inside the worktree `/Users/Chuo/CODE/polliny/.claude/worktrees/redesign-ui-interface-13d75c`.
- Change files only with Edit/Write. Never with Bash (`sed -i`, `cat >`, `rm`, `cp`, `prettier --write`, node/python writers). The only deletions are the two tracked files the plan names (`components/Brand.tsx`, `app/globals.css`), each with `git rm <file>` as its own command, so git history keeps them.
- No new runtime or dev dependency.
- Before touching `layout.tsx`, fonts or routes, read the relevant guide in `apps/web/node_modules/next/dist/docs/`.
- No `Date.now()` or other impure calls during render (react-hooks purity rule); no JSX inside try/catch.
- Lint: `pnpm --filter web exec eslint .` must report 0 problems (warnings count). `pnpm --filter web exec tsc --noEmit`, `pnpm --filter web test`, `pnpm --filter web build` must pass. Redirect output to a file in the scratchpad and check the exit code; never judge a piped command.
- The landing must look the same as the Task 1 baseline after every task (style snapshot diff empty, screenshots match at 1440, 1100, 375).
- Token values exactly as the spec lists them (copied into Task 2's test).
- Commission status colours: Locked → `--pollen-text`, Released → `--ink`, Cancelled → `--ink-muted`, Unfunded → `--ink-muted`. `--positive`/`--negative` only for notices and form errors.
- Commit style: `type(web): summary`, bullet body, trailer line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never stage `.claude/` or `apps/web/design/`. Run `git status` right before every commit (other sessions share this tree).
- Scratchpad for snapshots and logs: `$S=/private/tmp/claude-502/-Users-Chuo-CODE-polliny--claude-worktrees-redesign-ui-interface-13d75c/e5f1d563-a26c-4b24-a444-b58910bdf256/scratchpad`.
- Dev server: preview config `web-landing` on port 3200 (`.claude/launch.json`).

## Review Focus

1. Long shop domains and product titles at 375 px must wrap, never cause horizontal scroll. Pinned in Task 5 (fixture data) and checked in Tasks 6–9 (`scrollWidth === innerWidth`).
2. Disabled and busy controls must read as disabled on dark (Connect store before the shop exists, Save while busy). Pinned in Task 4 (`:disabled` style) and checked in Task 6 (fixture `?state=new`).
3. Empty states (no on-chain shop, no products, no commissions) must stay readable and keep the page layout. Pinned in Task 5 (`new` fixture) and checked in Tasks 7–9.
4. Keyboard focus must be visible on every control, including the product switch, on the dark canvas. Pinned in Task 2 (focus ring rule) and checked by tabbing in Task 8.
5. `prefers-reduced-motion` must stop all row and tick motion on the dashboard too. Pinned in Task 2 (base rule covers `.pl` everywhere) and checked in Task 10.

---

### Task 1: Baseline

**Files:**
- Commit: `apps/web/app/demo/{AgentPanel,Illustrations,LiveBlocks,page}.tsx`, `apps/web/app/demo/landing.css`, the spec and this plan.
- Create (scratchpad, not committed): `$S/style-snapshot.js`, `$S/compare-styles.mjs`, `$S/baseline-demo.json`, screenshots.

**Interfaces:**
- Produces: `$S/style-snapshot.js` (browser snippet returning a JSON map `selectorKey → sorted style signatures`), `$S/compare-styles.mjs <a.json> <b.json>` (prints differing keys, exits 1 on any difference), `$S/baseline-demo.json`.

- [ ] **Step 1: Re-check the tree.** Run `git status --short`. Expected: only the five `app/demo/*` files modified, plus untracked `.claude/`, `apps/web/design/`, the spec and the plan.
- [ ] **Step 2: Commit the approved landing work, the spec and the plan.**

```bash
git add apps/web/app/demo/AgentPanel.tsx apps/web/app/demo/Illustrations.tsx apps/web/app/demo/LiveBlocks.tsx apps/web/app/demo/page.tsx apps/web/app/demo/landing.css docs/superpowers/specs/2026-11-27-polliny-design-system-design.md docs/superpowers/plans/2026-11-27-polliny-design-system.md
git commit -m "feat(web): flat comparison table, developer setup and footer on /demo" -m "- Compare table: Polliny column marked by colour and one vertical rule, logo in its header.
- Developers: numbered setup steps, config card, five-tool strip.
- Footer: brand, button and three link columns on the right; no duplicated devnet line.
- Design system spec and implementation plan.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 3: Write `$S/style-snapshot.js`** (Write tool). It walks `document.querySelectorAll(".pl *")`, keys each element by `tagName + "." + sorted classList` (dropping `pl-row-in*` and `pl-tick` classes, which come and go), and records these computed properties joined by `|`: `display, position, color, background-color, background-image, font-family, font-size, font-weight, line-height, letter-spacing, padding, margin, border-top, border-right, border-bottom, border-left, border-radius, gap, grid-template-columns, opacity, box-shadow, text-transform`. Value per key: sorted unique signatures. Width and height are left out (live numbers change them).
- [ ] **Step 4: Write `$S/compare-styles.mjs`** that loads two such JSON files and prints every key missing on either side or with different signature arrays; exit code 1 when anything differs.
- [ ] **Step 5: Capture the baseline.** Start the preview, open `http://localhost:3200/demo`, wait 3 s, run the snippet with the browser JavaScript tool, Write the returned JSON to `$S/baseline-demo.json`. Take full-page screenshots at 1440×900, 1100×900 and 375×812 (scroll to top, middle, footer) and keep them in the conversation for later comparison.
- [ ] **Step 6: Self-check the tools.** Capture again into `$S/check.json` and run `node $S/compare-styles.mjs $S/baseline-demo.json $S/check.json`. Expected: exit 0 (snapshot is stable across reloads in example mode). If it is not stable, drop the unstable property from the snippet and recapture.

---

### Task 2: Token and base layer

**Files:**
- Create: `apps/web/styles/tokens.css`, `apps/web/styles/base.css`
- Modify: `apps/web/app/globals.css` (rename legacy tokens only), `apps/web/app/layout.tsx` (imports), `apps/web/app/demo/landing.css` (remove moved rules)
- Test: `apps/web/test/design-system.test.ts`

**Interfaces:**
- Consumes: Task 1 snapshot tools.
- Produces: app-wide custom properties at `:root` with the names below; base rules scoped under `.pl` (reset, links, focus, `t-*` type classes, `muted`, `mono`, `num`, `pollen-text`, `pl-wrap`, `pl-sec`, motion keyframes `pl-row-in`/`pl-tick`, reduced-motion rule). Later tasks use these names only.

- [ ] **Step 1: Write the failing test** `apps/web/test/design-system.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("design system tokens", () => {
  const tokens = read("styles/tokens.css");
  it.each([
    ["--canvas", "#111111"], ["--surface", "#191919"], ["--shot-ground", "#141414"],
    ["--ink", "#f5f5f5"], ["--ink-muted", "#ffffff8e"], ["--hairline", "#fcfcfc11"],
    ["--fill-subtle", "#fcfcfc09"], ["--secondary-fill", "#ffffff14"],
    ["--secondary-fill-hover", "#ffffff24"], ["--pollen", "#f5b83d"],
    ["--pollen-soft", "#f5b83d38"], ["--pollen-text", "#f5b83d"], ["--on-pollen", "#000000"],
    ["--positive", "#3dd68c"], ["--negative", "#e5484d"],
  ])("defines %s as %s on :root", (name, value) => {
    expect(tokens).toMatch(new RegExp(`:root[^}]*${name}:\\s*${value};`, "s"));
  });

  it("legacy globals no longer define the shared token names", () => {
    const legacy = read("app/globals.css");
    for (const name of ["--ink", "--surface", "--pollen", "--line", "--muted", "--ground"]) {
      expect(legacy).not.toMatch(new RegExp(`\\s${name}:`));
    }
  });

  it("layout loads legacy first, then tokens, base, components", () => {
    const layout = read("app/layout.tsx");
    const order = ["./globals.css", "@/styles/tokens.css", "@/styles/base.css", "@/styles/components.css"]
      .map((s) => layout.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
```

- [ ] **Step 2: Run it.** `pnpm --filter web exec vitest run test/design-system.test.ts > $S/t2.log 2>&1; echo $?` Expected: non-zero, missing `styles/tokens.css`.
- [ ] **Step 3: Rename legacy tokens in `app/globals.css`** with Edit `replace_all`, one token prefix at a time: `--ink` → `--old-ink`, `--ground` → `--old-ground`, `--surface` → `--old-surface`, `--line` → `--old-line`, `--muted` → `--old-muted`, `--pollen` → `--old-pollen`, `--leaf` → `--old-leaf`, `--sky` → `--old-sky`, `--rust` → `--old-rust`, `--gutter` → `--old-gutter`, `--radius-` → `--old-radius-`. (Prefix replacement also renames `--ink-soft`, `--pollen-deep` etc. consistently.) No visual change on the dashboard.
- [ ] **Step 4: Create `styles/tokens.css`** with a `:root` block holding every token from the `.pl { … }` block at the top of `landing.css` (colours, `--illo-1..3`, `--shadow-panel`, `--font-sans`, `--font-mono`), plus `--radius-pill: 1000px; --radius-card: 12px; --radius-control: 8px; --radius-chip: 4px; --section-space: 96px; --content-max: 1440px;` and `--gutter: 80px` with the existing 1200/640 media overrides moved here (`40px`, `16px`).
- [ ] **Step 5: Create `styles/base.css`** by moving, verbatim and with the same selectors, from `landing.css`: the `.pl` root block minus its token declarations, the `.pl *` box-sizing rule, `body:has(.pl)`, `color-scheme`, the resets (`.pl h1…`, `.pl p`, lists, `.pl a`), the "Type (DS styles)" section, the "Layout" section (`pl-wrap`, `pl-sec`, `pl-head*`, `pl-lead`, `muted`/`mono`/`num`/`pollen-text` helpers), and the motion keyframes with their reduced-motion block. Add `.pl :focus-visible { outline: 2px solid var(--pollen); outline-offset: 2px; border-radius: 4px; }`.
- [ ] **Step 6: Create an empty `styles/components.css`** (header comment only) and import in `app/layout.tsx` in this order after the font setup: `./globals.css`, `@/styles/tokens.css`, `@/styles/base.css`, `@/styles/components.css`.
- [ ] **Step 7: Run the test.** Same command. Expected: exit 0.
- [ ] **Step 8: Landing parity.** Reload `/demo`, capture the snapshot into `$S/t2-demo.json`, run `node $S/compare-styles.mjs $S/baseline-demo.json $S/t2-demo.json`. Expected: exit 0. Open `/dashboard` signed out: still the old light look.
- [ ] **Step 9: Lint, types.** Lint and `tsc` as in Global Constraints. Expected: 0 problems, exit 0.
- [ ] **Step 10: Commit** `feat(web): app-wide design tokens and base styles` (stage the two new files, `globals.css`, `layout.tsx`, `landing.css`, the test).

---

### Task 3: Shared component styles and status tones

**Files:**
- Modify: `apps/web/styles/components.css`, `apps/web/app/demo/landing.css`, `apps/web/app/demo/LiveBlocks.tsx`
- Create: `apps/web/lib/statusTone.ts`
- Test: `apps/web/test/design-system.test.ts` (extend), `apps/web/test/status-tone.test.ts`

**Interfaces:**
- Produces:
  - `export const STATUS_TONE: Record<CommissionStatusName, "pollen-text" | "ink" | "muted">` and `export function statusTone(status: CommissionStatusName): string` returning the utility class (`"pollen-text"`, `""` for ink, `"muted"`), in `lib/statusTone.ts`.
  - Shared classes in `components.css`: `pl-btn` (+`--primary/--secondary/--sm/--xs`), `pl-btns`, `pl-tlink`, `pl-card`, `pl-well`, `pl-well__top`, `pl-rows`, `pl-dot` (+`--free/--locked`), `pl-livedot`, `pl-tag`, `pl-band`/`pl-cell`, `pl-stats`, `pl-meter*`, `pl-feed*`, `pl-code*`, `pl-cmd`, `pl-nav*`, `pl-logo*`, `pl-foot__base`, `pl-foot__net`, `pl-foot__chain`, and the product tiles (`.pl .tiles`, `.pl .tile*`).

- [ ] **Step 1: Write `test/status-tone.test.ts`** asserting `statusTone("Locked") === "pollen-text"`, `statusTone("Released") === ""`, `statusTone("Cancelled") === "muted"`, `statusTone("Unfunded") === "muted"`.
- [ ] **Step 2: Extend `design-system.test.ts`** with a class-coverage test: collect every `className` string literal and template literal in `app/**/*.tsx` and `components/**/*.tsx` (regex over file text; split on whitespace; skip tokens containing `${`), keep tokens matching `/^(pl-|t-)[a-z0-9_-]+$/`, and assert each appears as `.${token}` followed by a non-word character in the concatenation of `styles/*.css`, `app/demo/landing.css` and (if present) `app/dashboard/dashboard.css`. Use `node:fs` `readdirSync` with `recursive: true`.
- [ ] **Step 3: Run both tests.** Expected: status-tone fails (module missing); coverage passes (nothing moved yet).
- [ ] **Step 4: Implement `lib/statusTone.ts`** and make `LiveBlocks.tsx` use it in place of its local `AMOUNT_TONE` map (same output classes; the landing must not change).
- [ ] **Step 5: Move rules from `landing.css` to `components.css`**, verbatim, same selectors: Buttons section; `pl-card`, `pl-tlink`; announcement/nav (`pl-announce`, `pl-livedot`, `pl-nav*`, `pl-logo*`, `pl-mark`, `pl-wordmark`); side-card wells (`pl-well*`, `pl-rows`, `pl-dot*`); `pl-tag`; meter; ledger feed rows (`pl-feed*`); stat band (`pl-band`, `pl-cell`, `pl-stats`); code card (`pl-code*`, `pl-cmd`); footer base row (`pl-foot__base`, `pl-foot__net`, `pl-foot__chain`); tiles (`.pl .tiles`, `.pl .tile*`). Move each rule's responsive lines into matching media blocks in `components.css`. Then copy into `components.css` the properties of `.tiles`/`.tile*` from `globals.css` that the landing still inherits (aspect-ratio, object-fit, grid) as `.pl .tile*` declarations, so Task 10 can delete `globals.css` safely.
- [ ] **Step 6: Run all tests.** `pnpm --filter web test > $S/t3.log 2>&1; echo $?` Expected: 0.
- [ ] **Step 7: Landing parity** (snapshot diff exit 0, screenshots match at 1440/1100/375).
- [ ] **Step 8: Lint, types**, then **commit** `feat(web): shared component styles and commission status tones`.

---

### Task 4: React primitives and Logo

**Files:**
- Create: `apps/web/components/ui/Button.tsx`, `SectionHead.tsx`, `Stat.tsx`, `Field.tsx`, `Tag.tsx`, `Logo.tsx`, `index.ts`
- Modify: `apps/web/app/demo/Illustrations.tsx` (remove `Mark`/`Logo`), `apps/web/app/demo/page.tsx` (import `Logo` from `@/components/ui`)
- Test: `apps/web/test/ui-button.test.ts`

**Interfaces:**
- Produces (all exported from `@/components/ui`):
  - `buttonClass(opts: { variant?: "primary" | "secondary"; size?: "md" | "sm" | "xs"; className?: string }): string` — default `primary`, `md`; returns e.g. `"pl-btn pl-btn--primary"`, `"pl-btn pl-btn--secondary pl-btn--sm extra"`.
  - `Button(props: { variant?; size?; className?; children: ReactNode } & ({ href: string; external?: boolean } | ButtonHTMLAttributes<HTMLButtonElement>))` — `href` starting with `/` renders `next/link`, other `href` renders `<a>` (`target="_blank" rel="noreferrer"` when `external`), no `href` renders `<button type="button">` unless `type` is given.
  - `SectionHead(props: { id: string; n?: string; title: string; second?: string; lead?: ReactNode })` — markup of the landing's `pl-head` (left `h2.t-title` with optional `pl-head__n`, right `p.t-title` with muted second line and optional `p.t-lead pl-lead`).
  - `Stat(props: { label: string; value: ReactNode; unit?: string; tone?: string })` — one cell of `pl-stats`: `dt.t-caption.muted`, `dd.t-num-lg` (+ `tone` class) with optional muted unit.
  - `Field(props: { id: string; label: string; hint?: string; error?: string | null; suffix?: string; children: ReactElement })` — label, optional hint, the input (wrapped in `pl-input-suffix` when `suffix`), error text with `role="alert"`; classes defined in Task 6.
  - `Tag(props: { children: ReactNode; tone?: "pollen" | "neutral" })` — `span.pl-tag` (+ `pl-tag--neutral`).
  - `Logo()` and `Mark()` — moved unchanged from `Illustrations.tsx` (keep the `useId` mask ids).

- [ ] **Step 1: Write `test/ui-button.test.ts`** for `buttonClass`: `buttonClass({})` → `"pl-btn pl-btn--primary"`; `buttonClass({ variant: "secondary", size: "sm" })` → `"pl-btn pl-btn--secondary pl-btn--sm"`; `buttonClass({ size: "xs", className: "x" })` → `"pl-btn pl-btn--primary pl-btn--xs x"`. Import from `@/components/ui/buttonClass` (a JSX-free file so the node test can load it; `Button.tsx` and `index.ts` re-export it).
- [ ] **Step 2: Run it.** Expected: fails, module missing.
- [ ] **Step 3: Add the primitives' styles to `components.css`** (so the class-coverage test passes from this task on): `pl-tag--neutral` (`--secondary-fill` background, `--ink-muted` text); `pl-field` (flex column, gap 8px), `pl-field__label` (`t-small-strong`), `pl-field__hint` (`t-caption muted`), `pl-field__error` (`t-caption`, `--negative`); `pl-input` (height 48px, padding 0 16px, `--surface` background, 1px `--hairline` border, `--radius-card`, `--pollen` border on focus, placeholder `--ink-muted`); `pl-input-suffix` (the input and its trailing unit inside one box); `pl-btn:disabled` and `pl-btn[aria-busy="true"]` (opacity 0.4, `cursor: not-allowed`, hover unchanged); `pl-notice` on `--surface`, `--radius-card`, padding 12px 16px, `t-small`, with a 2px left rule and text tint per variant `--ok` (`--positive`), `--error` (`--negative`), `--pending` (`--pollen`).
- [ ] **Step 4: Implement the primitives** listed in Interfaces. Move `Mark`/`Logo` into `components/ui/Logo.tsx`; update every import (`app/demo/page.tsx`, anything else `grep -rn "Logo\b" apps/web/app` finds). The landing keeps its existing markup otherwise (no switch to `Button` there).
- [ ] **Step 5: Run all tests.** Expected: 0.
- [ ] **Step 6: Landing parity**, lint, types, **commit** `feat(web): UI primitives and shared Polliny logo`.

---

### Task 5: Dashboard frame, fixture preview and shell

**Files:**
- Create: `apps/web/app/dashboard/DashboardFrame.tsx`, `apps/web/app/dashboard/dashboard.css`, `apps/web/lib/client/fixtures.ts`, `apps/web/app/dev/dashboard/page.tsx`
- Modify: `apps/web/app/dashboard/layout.tsx`, `apps/web/app/dashboard/DashboardShell.tsx`, `apps/web/lib/client/shop.tsx`, `apps/web/lib/client/wallet.tsx`
- Delete: `apps/web/components/Brand.tsx` (`git rm`)
- Test: `apps/web/test/dashboard-fixture.test.ts`

**Interfaces:**
- Consumes: `exampleView(nowMs)` from `app/demo/example.ts`; `Logo`, `Button`, `Tag` from `@/components/ui`.
- Produces:
  - `dashboardFixture(state: "full" | "new", nowMs: number): DashboardView` in `lib/client/fixtures.ts`. `full`: `exampleView(nowMs)` plus `shop: { shopDomain: "aurora-and-ash-handmade-ceramics-studio.myshopify.com", buyerDiscountPct: 10, credentialsSaved: true }`, `wallet: { lamports: 2_000_000_000, usdcUnits: "125000000" }`, eight products (one titled `"Hand-thrown stoneware mug with speckled oatmeal glaze, 350 ml, dishwasher safe"`, two with `imageUrl: null`, three `active: false`). `new`: same addresses, `onchain: null`, `shop: null`, `products: []`, `commissions: []`, `wallet` as above.
  - `ShopFixtureProvider({ view, children })` in `shop.tsx` and `WalletFixtureProvider({ address, children })` in `wallet.tsx`, each providing its existing context with a static value (session = address; actions resolve to no-ops).
  - `DashboardFrame({ children, active }: { children: ReactNode; active?: string })` — the presentational shell: nav, account bar, `main`, footer. `DashboardShell` = providers + `Gate` + `DashboardFrame` (active from `usePathname()`).
  - Route `/dev/dashboard?page=overview|connect|products|budget|commissions&state=full|new` that calls `notFound()` when `process.env.NODE_ENV === "production"`, renders fixture providers + `DashboardFrame` + the chosen page's default export.

- [ ] **Step 1: Write `test/dashboard-fixture.test.ts`**: for `full`, `onchain` not null, `shop.shopDomain.length > 50`, `products.length === 8`, `products.filter(p => !p.active).length === 3`, `products.filter(p => p.imageUrl === null).length === 2`; for `new`, `onchain === null`, `products.length === 0`, `commissions.length === 0`; both have `wallet.usdcUnits === "125000000"`.
- [ ] **Step 2: Run it.** Expected: fails, module missing.
- [ ] **Step 3: Implement `fixtures.ts`** and the two fixture providers. Run the test. Expected: pass.
- [ ] **Step 4: Split `DashboardShell.tsx`** into providers + `Gate` + `DashboardFrame` (new file). In `layout.tsx` drop the old `topbar` header and `Footer`; the frame renders everything inside one `<div className="pl pl-app">`.
- [ ] **Step 5: Build the frame on shared classes.** Nav: `pl-wrap pl-nav` with `Logo` linking to `/demo`, the five tab links as `t-nav` (active: ink plus a 2px pollen bottom border, others `--ink-muted`), `Tag` "Solana devnet", a `Button variant="secondary" size="sm" href="/demo"` "Live demo shop". Account bar on the right of the nav row when signed in: `t-small muted` wallet with `mono` short address and a `Button variant="secondary" size="xs"` "Sign out". Footer: `pl-wrap` + `pl-foot__base` with copyright and disclosure on the left, chain addresses from `view` (`Addr` for shop account, vault, program) in `pl-foot__chain` when a view exists, and `pl-foot__net` with `pl-livedot`. Page-level layout (main padding 64px top / 96px bottom, 1440 grid, tab row scrolls horizontally under 640px) goes in `dashboard.css`, imported by `layout.tsx`.
- [ ] **Step 6: Restyle `Gate`** like the landing's closing section: `h1.t-display` with the muted second sentence in a `span.muted` on its own line, `Button` primary for Connect / Install Phantom / Sign in, `Button variant="secondary"` for Try again, loading text as `t-body muted`. Error uses `pl-notice pl-notice--error` (Task 4).
- [ ] **Step 7: Create `app/dev/dashboard/page.tsx`** as described. Delete `components/Brand.tsx` with `git rm apps/web/components/Brand.tsx`.
- [ ] **Step 8: Verify.** Tests, lint, types. Browser: `/dashboard` signed out (gate in landing style, dark canvas), `/dev/dashboard?page=overview&state=full` and `&state=new` at 1440 and 375 (nav, account bar, footer; pages themselves still legacy-styled until their task). `document.documentElement.scrollWidth === innerWidth` at 375. Landing parity.
- [ ] **Step 9: Commit** `feat(web): dashboard shell on the design system, with a dev fixture preview`.

---

### Task 6: Forms, notices and the Connect page

**Files:**
- Modify: `apps/web/styles/components.css`, `apps/web/components/TxNotice.tsx`, `apps/web/components/CopyButton.tsx`, `apps/web/app/dashboard/connect/page.tsx`

**Interfaces:**
- Consumes: `Field`, `Button`, `SectionHead` from `@/components/ui`.
- Consumes also: Task 4's field, input, notice and disabled-button classes.
- Produces classes: `pl-form` (flex column, gap 24px), `pl-form__row` (two columns ≥ 640px, one below).

- [ ] **Step 1: Add `pl-form` and `pl-form__row`** to `components.css`.
- [ ] **Step 2: `TxNotice`** renders `p.pl-notice.pl-notice--{ok|error|pending}`; `CopyButton` default `className` becomes `buttonClass({ variant: "secondary", size: "xs" })`.
- [ ] **Step 3: Rebuild `connect/page.tsx`** markup (logic unchanged): `SectionHead` (id `connect-title`, title "Connect your store", second "Two parts", lead = existing lede text); the two parts as the landing's numbered setup list pattern (`ol` with pollen counters, hairline rows) holding `pl-form` + `Field`s; created-shop message as `pl-notice pl-notice--ok`; submit buttons via `Button` (`type="submit"`, `disabled` as today). Shopify help paragraph as `t-small muted`.
- [ ] **Step 4: Verify** `/dev/dashboard?page=connect&state=new` (create form active; "Connect store" visibly disabled with the "Create the shop on Solana first" note) and `&state=full` (connected notice) at 1440 and 375, no horizontal scroll; tab through every field and button and see the pollen focus ring. Tests, lint, types, landing parity.
- [ ] **Step 5: Commit** `feat(web): design-system forms and notices; Connect page`.

---

### Task 7: Overview, vault meter and track record

**Files:**
- Modify: `apps/web/components/VaultMeter.tsx`, `apps/web/components/Reputation.tsx`, `apps/web/app/dashboard/page.tsx`, `apps/web/app/dashboard/dashboard.css` (only if a dashboard-only rule is needed)

**Interfaces:**
- Consumes: `Stat`, `SectionHead`, `Tag`, `Button` from `@/components/ui`; `pl-well`, `pl-meter*`, `pl-stats`, `pl-rows` classes.
- Produces: `VaultMeter({ view, title })` and `Reputation({ chain })` with unchanged props and `data-testid="free-balance"` / `"locked-balance"` kept on the two figures.

- [ ] **Step 1: `VaultMeter`** becomes a `pl-card pl-well`: `pl-well__top` with title and terms (commission, hold window) as `t-small muted`, two `Stat`s (free with `pl-dot--free`, locked with `pl-dot--locked` and `pollen-text`), the shared meter, addresses row as `t-caption muted` with `Addr`. No-shop text as `t-body muted`. No `wrap` or full-bleed band.
- [ ] **Step 2: `Reputation`** renders `dl.pl-stats` of five `Stat`s (labels unchanged); empty text `t-body muted`.
- [ ] **Step 3: Overview page:** `SectionHead` (title = shop domain or "Your shop", second line = existing status sentence); setup checklist as `pl-rows` rows: step number or check in a pollen counter, `t-body` title, `t-small muted` detail, `Tag` "Done" (neutral) or `Button variant="secondary" size="xs" href` "Open"; then `VaultMeter`; then a `pl-sec`-spaced block "Track record agents see" with `Reputation`.
- [ ] **Step 4: Verify** overview `full` and `new` at 1440 and 375 (long domain wraps, empty states readable, no horizontal scroll). Tests, lint, types, landing parity.
- [ ] **Step 5: Commit** `feat(web): Overview, vault meter and track record on the design system`.

---

### Task 8: Products and Budget

**Files:**
- Modify: `apps/web/app/dashboard/products/page.tsx`, `apps/web/app/dashboard/budget/page.tsx`, `apps/web/styles/components.css` (switch), `apps/web/app/dashboard/dashboard.css` (product row grid)

**Interfaces:**
- Consumes: `Field`, `Button`, `SectionHead`, `Stat` from `@/components/ui`; Task 6 form classes.
- Produces: `agentEarnUnits(priceCents: number, commissionBps: number, buyerDiscountPct: number): bigint` in `lib/format.ts`, the formula now inline in `ProductTiles` (`priceCents × 10_000 × (100 − discount) × bps / 1_000_000`); `ProductTiles` switches to it with identical output. Test in `test/format-earn.test.ts`: `agentEarnUnits(2500, 1000, 10) === 2_250_000n` and `agentEarnUnits(1999, 1500, 0) === 2_998_500n`.
- Produces: `pl-switch` (a visually styled `input[type=checkbox]` with `role="switch"`: 36×20 track on `--secondary-fill`, pollen when checked, knob 16px, focus ring from base, disabled at 0.4 opacity) in `components.css`; dashboard-only `dash-products` row grid in `dashboard.css`.

- [ ] **Step 0: Write `test/format-earn.test.ts`** (values in Interfaces), run it (fails), add `agentEarnUnits` to `lib/format.ts`, switch `ProductTiles` to it, run it (passes). Landing parity unchanged.
- [ ] **Step 1: Products page** (logic unchanged): `SectionHead`; commission and buyer-discount forms as two `pl-card` blocks side by side (stack under 900px) with `Field suffix="%"`; product list as `ul.pl-rows.dash-products`, each row: 48px thumbnail (`img` with `--radius-control`, or a `--surface` placeholder square when `imageUrl` is null), title `t-body` (wraps), price `t-small muted`, "Agent earns X USDC" `t-small pollen-text` (shown only when price and an on-chain rate exist) computed with `agentEarnUnits` (below), and the "Offer to agents" `label` with `input.pl-switch` (`role="switch"`). Row error as `pl-field__error`. Under 640px the row becomes thumbnail + text block, switch on its own line.
- [ ] **Step 2: Budget page:** `SectionHead`; wallet and vault balances as a `pl-stats` band (`Stat`s); deposit and withdraw as two `pl-card` blocks with `pl-form` and `Field suffix="USDC"`; existing notes `t-small muted`.
- [ ] **Step 3: Verify** both pages `full` and `new` at 1440 and 375: the 80-character product title wraps, image-less rows keep alignment, disabled products read as off, no horizontal scroll; tab to a switch and toggle with Space (focus ring visible). Tests, lint, types, landing parity.
- [ ] **Step 4: Commit** `feat(web): Products and Budget pages on the design system`.

---

### Task 9: Commissions and the commission list

**Files:**
- Modify: `apps/web/components/CommissionList.tsx`, `apps/web/app/dashboard/commissions/page.tsx`, `apps/web/styles/components.css` (hold bar, only if not already shared)

**Interfaces:**
- Consumes: `statusTone` from `@/lib/statusTone`; `pl-feed*` classes; `Button`, `SectionHead`, `Tag`.
- Produces: `CommissionList` with unchanged props and exported `secondsLeft` (the landing imports it).

- [ ] **Step 1: `CommissionList`** renders `ul` of `pl-feed` rows (no slide-in class on the dashboard): status as `Tag` coloured by `statusTone`, amount `t-num-lg` with `t-caption muted` "USDC on a X order", agent `Addr`, the hold text and a 2px hold bar (track `--secondary-fill`, fill `--pollen`), tx links and the `action` slot right-aligned. Header row as `t-caption muted` above the list (hidden under 900px, where rows stack as in the landing feed). Empty text `t-body muted`.
- [ ] **Step 2: Commissions page:** `SectionHead`; `Reputation` band; list block with `TxNotice`; Release button = `Button size="xs"` primary; the note under the list `t-small muted`.
- [ ] **Step 3: Verify** `full` (Locked, Released, Cancelled rows; one Locked with time left, one ready to release) and `new` (empty text) at 1440 and 375. Confirm `/demo`'s ledger still imports `secondsLeft` and the landing snapshot diff is empty. Tests, lint, types.
- [ ] **Step 4: Commit** `feat(web): Commissions page and ledger-style commission rows`.

---

### Task 10: Retire the legacy system

**Files:**
- Delete: `apps/web/app/globals.css` (`git rm`)
- Modify: `apps/web/app/layout.tsx`, `apps/web/test/design-system.test.ts`, any file still using a legacy class

**Interfaces:**
- Produces: the root layout loads only `tokens.css`, `base.css`, `components.css`; `<body className="pl">`; fonts are only PP Neue Montreal (`--font-neue`) and JetBrains Mono (`--font-jetbrains`).

- [ ] **Step 1: Extend `design-system.test.ts`:** assert `app/globals.css` does not exist; assert `layout.tsx` does not mention `Bricolage_Grotesque` or `Public_Sans`; assert no `className` token in `app/**/*.tsx` or `components/**/*.tsx` is in `["wrap","btn","btn-quiet","btn-small","btn-pollen","panel","lede","field","form","form-row","suffix-input","notice","notice-ok","notice-error","notice-pending","stats","stat","rows","rows-head","row","badge","vault","topbar","brand","dash-nav","dash-main","gate","small","checklist","check","check-done","product-row","product-rows","toggle","hint","balances","empty","ready","hold-bar","figure-label","figure-value"]`.
- [ ] **Step 2: Run it.** Expected: fails (globals still there).
- [ ] **Step 3: Remove the legacy layer.** Fix any remaining legacy class the test reports; `git rm apps/web/app/globals.css`; drop its import and the Bricolage/Public Sans/`--font-*` legacy font setup from `layout.tsx` (keep JetBrains Mono for `--font-mono`); put `className="pl"` on `<body>` and remove the now-redundant `pl` from the landing and dashboard wrappers only if the snapshot stays identical (otherwise keep them).
- [ ] **Step 4: Full checks.** Tests, lint (0 problems), `tsc`, `pnpm --filter web build` (each to its own log, exit codes checked).
- [ ] **Step 5: Final visual pass.** Landing snapshot diff exit 0 and screenshots at 1440/1100/375. Every dashboard page via `/dev/dashboard` (`full` and `new`) at 1440 and 375, plus `/dashboard` signed out. With reduced motion emulated (`matchMedia` check in the browser JavaScript tool and CSS emulation), no row or tick animation runs on `/demo`.
- [ ] **Step 6: Commit** `refactor(web): remove the legacy light stylesheet and fonts`.

---

### Task 11: Reference and the claude.ai design system

**Files:**
- Create: `apps/web/styles/README.md`
- Update (outside the repo, after owner OK): the Polliny design system artifact on claude.ai

- [ ] **Step 1: Write `styles/README.md`:** file map and load order; token table (name, value, use); type classes table; status-tone rule; every shared class with a one-line purpose and a minimal markup example; the React primitives and their props; rules: shared classes live in `components.css`, page-only rules in the page's CSS, `.pl .x` is needed only when overriding a base reset, no new colours outside `tokens.css`, dashboard stays calm (no slide-in); how to add a page (wrap content in `pl-wrap`, open with `SectionHead`, check `/dev/dashboard`-style fixture at 1440 and 375).
- [ ] **Step 2: Commit** `docs(web): design system reference`.
- [ ] **Step 3: Read the claude.ai design system's `project/README.md`** with the Artifact tool and follow its own rules for what to update: tokens.json values from `styles/tokens.css`; colour and type cards; new cards for footer, comparison table, developer setup list, form fields, notices, switch.
- [ ] **Step 4: Ask the owner before publishing**, then publish the update and give them the link.
