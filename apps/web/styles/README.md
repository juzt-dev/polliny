# Polliny design system

One dark theme, one accent (pollen), PP Neue Montreal, hairlines instead of boxes. The landing
(`/demo`) and the shop dashboard (`/dashboard/*`) build on the same files. Read this before
adding a page; you should not need to read `landing.css`.

## Files and load order

`app/layout.tsx` imports the three shared files in this order, and puts `class="pl"` on `<body>`:

| Order | File | Holds |
|-------|------|-------|
| 1 | `styles/tokens.css` | `:root` custom properties (colour, fonts, radius, layout). |
| 2 | `styles/base.css` | Element reset, `.pl` root, links, focus ring, `t-*` type classes, layout helpers (`pl-wrap`, `pl-sec`, `pl-head*`, `pl-lead`), live-motion keyframes. |
| 3 | `styles/components.css` | Shared component classes (below). |
| route | `app/demo/landing.css` | Landing-only blocks (hero, logo strip, shots, panel, compare table, developers, FAQ, closing, footer links). Imported by `app/demo/page.tsx`. |
| route | `app/dashboard/dashboard.css` | Dashboard-only layout (`pl-app` frame, checklist, vault, products list, commission feed columns, tabs, gate). Imported by `DashboardFrame.tsx` and `app/dashboard/layout.tsx`. |

Fonts (`app/layout.tsx`): PP Neue Montreal as `--font-neue` (local files in `app/fonts/`), JetBrains
Mono as `--font-jetbrains`. Weights in use: 400, 450 (body), 500 (`pl-wordmark`), 550 (medium),
600 (`tile-earn`).

**Route CSS persists across client navigation.** Once a route's CSS file has loaded (for example
`landing.css` after a visit to `/demo`), Next keeps it on the page when you navigate to another
route. So a page's CSS must only target that page's own prefixed classes (`pl-app*`, `dash-*`,
the landing's block classes), never a shared class or a `t-*` class on its own, or it will
restyle other pages after navigation. A responsive step every page needs goes in `base.css`.

There is no light mode (`color-scheme: dark`).

## Tokens (`tokens.css`)

Pages and components read these names only. No new colour outside this file.

### Colour

| Token | Value | Use |
|-------|-------|-----|
| `--pollen` | `#f5b83d` | The accent: primary button fill, focus ring, switch on, meter locked, live dot. |
| `--pollen-soft` | `#f5b83d38` | Tag background, live-dot halo, row-in wash for Locked. |
| `--pollen-text` | `#f5b83d` | Accent as text (Locked amounts, counters, `.s` in code). |
| `--on-pollen` | `#000000` | Text/icons on a pollen fill. |
| `--canvas` | `#111111` | Page ground; also the `pl-well` fill. |
| `--surface` | `#191919` | Cards, inputs, notices. |
| `--ink` | `#f5f5f5` | Primary text. |
| `--ink-muted` | `#ffffff8e` | Secondary text, labels, placeholders. |
| `--hairline` | `#fcfcfc11` | Dividers and 1px borders. |
| `--fill-subtle` | `#fcfcfc09` | Faint fill (meter track, code chip, image ground). |
| `--secondary-fill` | `#ffffff14` | Secondary button, neutral tag, switch track, hold-bar track. |
| `--secondary-fill-hover` | `#ffffff24` | Secondary button hover. |
| `--shot-ground` | `#141414` | Ground behind product shots (landing). |
| `--illo-1` | `#d8d8d8` | Illustration grey, lightest. |
| `--illo-2` | `#7b7b7b` | Illustration grey, mid. |
| `--illo-3` | `#4a4a4a` | Illustration grey, darkest. |
| `--positive` | `#3dd68c` | Success notices only. |
| `--negative` | `#ef5b5f` | Error notices and form errors only. |
| `--shadow-panel` | `0 30px 80px #0000008c` | The floating landing panel. |

### Type, shape, layout

| Token | Value | Use |
|-------|-------|-----|
| `--font-sans` | `var(--font-neue), "PP Neue Montreal", Inter, system-ui, sans-serif` | All text. |
| `--font-mono` | `var(--font-jetbrains), "JetBrains Mono", ui-monospace, monospace` | Code, addresses (`.mono`, `t-code*`). |
| `--radius-pill` | `1000px` | Buttons, tags. |
| `--radius-card` | `12px` | Cards, inputs, notices. |
| `--radius-control` | `8px` | Small controls (product thumbnail). |
| `--radius-chip` | `4px` | Chips. |
| `--section-space` | `96px`; `64px` at max-width 640px | Vertical padding of `pl-sec`. |
| `--content-max` | `1440px` | Max width of `pl-wrap`. |
| `--gutter` | `80px`; `40px` at max-width 1200px; `16px` at max-width 640px | Side padding of `pl-wrap`. |

Not in `tokens.css` (absent, do not assume): spacing scale, motion/easing tokens. Spacing is plain
px in the CSS; keyframes live in `base.css`.

## Type classes (`base.css`, scoped under `.pl`)

| Class | Size / line | Weight | Letter-spacing | Use |
|-------|-------------|--------|----------------|-----|
| `t-display` | 40 / 48 | 400 | -0.4px | Page-level display title (gate, closing). |
| `t-title` | 30 / 40 | 400 | -0.3px | Section and page titles (`SectionHead`). |
| `t-heading` | 24 / 32 | 400 | -0.12px | Block headings, counters. |
| `t-subheading`, `t-lead` | 20 / 28 | 400 | 0.1px | Lead paragraphs. |
| `t-body`, `t-nav` | 16 / 24 | 450 | 0.24px | Body copy, nav links. |
| `t-small` | 14 / 20 | 400 | 0.14px | Secondary copy, rows. |
| `t-small-strong` | 14 / 20 | 550 | 0.14px | Emphasised small text. |
| `t-caption` | 12 / 16 | 450 | 0.24px | Labels, tags, footnotes. |
| `t-logo` | 18 / 24 | 550 | 0 | Wordmark text size. |
| `t-num-xl` | 44 / 48 | 400 | -0.88px | Big figures (tabular). |
| `t-num-lg` | 24 / 32 | 400 | -0.12px | Stat values (tabular). |
| `t-code` | 13 / 20 mono | 450 (inherited) | 0 | Code. |
| `t-code-small` | 12 / 16 mono | 450 (inherited) | 0 | Inline order refs, addresses. |

Utilities (also `.pl`-scoped): `muted` (ink-muted), `pollen-text`, `num` (tabular, no wrap),
`mono` (mono font, inherit size). The whole page has tabular figures on `body`.

At max-width 640px `base.css` steps `t-display` down to 32 / 40 (-0.32px) and `t-title` to
24 / 32 (-0.12px) on every page, and `--section-space` drops to 64px, so `pl-sec` pads 64px.

## Status tone rule

A commission's amount and status read through one mapping, defined once in `lib/statusTone.ts`:

| Status | Tone | Class from `statusTone()` | Colour |
|--------|------|---------------------------|--------|
| Locked | `pollen-text` | `pollen-text` | `--pollen-text` |
| Released | `ink` | none (default text) | `--ink` |
| Cancelled | `muted` | `muted` | `--ink-muted` |
| Unfunded | `muted` | `muted` | `--ink-muted` |

```tsx
import { statusTone } from "@/lib/statusTone";
<span className={statusTone(c.status)}>{usdc(c.amountUnits)}</span>
```

`--positive` and `--negative` are only for transaction notices and form errors, never for
commission rows. There is no per-status tag class; the dot in `pl-feed__kind` takes the status as
a class (`<i className="Locked">`) and `pl-row-in--<Status>` washes a new row.

## Shared classes (`components.css`)

Classes moved from the landing keep their original single-class selectors (landing parity);
newer ones are written `.pl .pl-x` (see Rules). Markup shown is minimal.

### Card and link

`pl-card`: surface panel, 12px radius.
`pl-tlink`: inline text link with a 14px trailing icon.

```html
<section class="pl-card">...</section>
<a class="t-body pl-tlink" href="/dashboard">Open dashboard <svg>...</svg></a>
```

### Buttons

`pl-btn`: 48px pill, 14px/550. Variants `pl-btn--primary` (pollen fill) and `pl-btn--secondary`
(translucent fill); sizes `pl-btn--sm` (36px), `pl-btn--xs` (28px). Default size has no class.
`disabled` or `aria-busy="true"` dims to 0.4 and turns hover feedback off. `pl-btns` is a wrapping
row with 12px gap.

```html
<div class="pl-btns">
  <button class="pl-btn pl-btn--primary">Deposit</button>
  <a class="pl-btn pl-btn--secondary pl-btn--sm" href="/demo">Live demo shop</a>
</div>
```

### Form fields and notices

`pl-field` (+ `__label`, `__hint`, `__error`): label, optional hint, control, optional error.
`pl-input`: 48px input on surface, hairline border, pollen border on focus. Inside a `pl-card`, `pl-input` and `pl-input-suffix` fill with `--canvas` instead (the inner input of a suffix box stays transparent).
`pl-input-suffix`: wrapper that puts a unit (USDC, %) inside the same box as the input.
`pl-form`: stacked form with 24px gap; `pl-form__row`: two columns from 640px.
`pl-notice` + `--ok` / `--error` / `--pending`: left-ruled strip for results.

```html
<form class="pl-form">
  <div class="pl-field">
    <label class="pl-field__label" for="amount">Amount</label>
    <p class="pl-field__hint">Wallet holds 125 USDC</p>
    <div class="pl-input-suffix">
      <input id="amount" class="pl-input" inputmode="decimal" />
      <span class="muted">USDC</span>
    </div>
    <p role="alert" class="pl-field__error">Enter an amount.</p>
  </div>
  <p class="pl-notice pl-notice--ok">Deposit confirmed.</p>
</form>
```

### Switch

`pl-switch`: checkbox drawn as a 36x20 track with a 16px knob. Use `<input type="checkbox" role="switch">`.

```html
<input type="checkbox" role="switch" class="pl-switch" checked aria-label="Offer to agents" />
```

### Setup list

`pl-setup`: numbered steps with pollen counters and hairline rows (landing Developers, dashboard
Connect). Put an `<h3>` in each `<li>`; `pl-cmd` is an inline command chip.

```html
<ol class="pl-setup">
  <li><h3 class="t-body">Create a keypair</h3><code class="pl-cmd">solana-keygen new</code></li>
</ol>
```

### Announcement, nav and logo

`pl-announce`: centred strip above the nav. `pl-livedot`: 6px pollen dot with halo.
`pl-nav`: flex nav row (`pl-nav__links`, `pl-nav__end`, which keeps to the right). At max-width
1024px `pl-nav__links` hides and `pl-menu` shows: a `<details>` whose `summary` is a small
secondary button and whose `pl-menu__panel` drops under the bar (rendered by
`app/demo/NavMenu.tsx`, which closes it on a link, Escape or an outside click). At max-width 640px
the end group's text link and primary button hide too, and the panel adds its `pl-menu__extra`
links. The dashboard uses its own `pl-app__tabs` row instead. `pl-logo`: lockup wrapper;
`pl-logo--sm` is the table-header size; `pl-mark` and `pl-wordmark` are the two parts
(use the `Logo` primitive instead of writing these).

```html
<header class="pl-wrap pl-nav">
  <a class="pl-logo" href="/demo">...</a>
  <nav class="pl-nav__links"><a class="t-nav" href="#a">Shops</a></nav>
  <div class="pl-nav__end">...</div>
</header>
```

### Tag, well, rows, dots, meter

`pl-tag`: pollen pill; `pl-tag--neutral`: grey pill. `pl-well` (+ `pl-well__top`): canvas-coloured
inset panel. `pl-rows`: label-left, value-right rows split by hairlines. `pl-dot` +
`pl-dot--free` / `pl-dot--locked`: 8px legend square; it only takes its size as a flex item, so
use it inside a `pl-rows` row (an `<i>` elsewhere stays inline and collapses). `pl-meter`: two-segment bar, first span ink
(free), last span pollen (locked).

```html
<div class="pl-well">
  <div class="pl-well__top"><span class="t-small">Vault</span><span class="pl-tag t-caption">Devnet</span></div>
  <div class="pl-meter" role="img" aria-label="40% locked"><span style="flex:60"></span><span style="flex:40"></span></div>
  <ul class="pl-rows">
    <li><span><i class="pl-dot pl-dot--free"></i>Free</span><span class="t-small num">60 USDC</span></li>
  </ul>
</div>
```

### Ledger feed row

`pl-feed`: five-column commission row (kind, order, amount, detail, links); at 900px it becomes
three columns. Parts: `pl-feed__kind` (status dot `<i class="Locked|Cancelled|Unfunded">`),
`__amt`, `__detail`, `__links`, `__empty`. `pl-holdbar` is the 2px hold-window progress bar
(child `<span>` width set inline).

```html
<ul>
  <li class="pl-feed">
    <span class="pl-feed__kind"><i class="Locked" aria-hidden></i>Locked</span>
    <span>Order <span class="t-code-small">#1042</span></span>
    <span class="pl-feed__amt pollen-text">3.80 USDC</span>
    <span class="pl-feed__detail muted">Releases in 6 days</span>
    <span class="pl-feed__links"><a href="#">Lock</a></span>
  </li>
</ul>
```

### Stat band

`pl-stats`: hairline grid of five cells (3 at 1200px, 2 at 640px); each direct `<div>` is a cell.
A last cell that would sit alone with empty space beside it spans the rest of its row.
Use `dl` with the `Stat` primitive.

```html
<dl class="pl-stats">
  <div><dt class="t-caption muted">Released</dt><dd class="t-num-lg">12.40 <span class="muted">USDC</span></dd></div>
</dl>
```

### Product tiles

`tiles` (grid, `auto-fill` 220px) with `tile`, `tile-img`, `tile-meta`, `tile-earn`. Unprefixed
names, scoped under `.pl`; markup comes from `components/ProductTiles`.

### Step band

`pl-band` (4 columns, 2 at 1200px, 1 at 640px) of `pl-cell` items with `pl-cell__text` and
`pl-cell__fig`. The first cell sits on `--surface`.

```html
<ol class="pl-band">
  <li class="pl-cell"><div class="pl-cell__text">...</div><div class="pl-cell__fig">...</div></li>
</ol>
```

### Code card

`pl-code` with `pl-code__bar` (title row) and a `<pre>`; wrap in `pl-card`. Inside `<pre>`, `.k`
is ink and `.s` is pollen. A copy button is a separate component (`components/CopyButton`), not a
class here.

```html
<div class="pl-card pl-code">
  <div class="pl-code__bar"><span class="t-small">mcp.json</span></div>
  <pre><span class="k">"command"</span>: <span class="s">"npx"</span></pre>
</div>
```

### Footer base row

`pl-foot__base`: top-ruled row, wraps, stacks at 640px. `pl-foot__chain`: chain address group.
`pl-foot__net`: network note with a live dot.

```html
<footer class="pl-wrap">
  <div class="pl-foot__base">
    <p class="t-caption muted">© 2026 Polliny</p>
    <p class="pl-foot__net t-caption"><span class="pl-livedot" aria-hidden></span>Solana devnet</p>
  </div>
</footer>
```

### Layout and motion (`base.css`)

`pl-wrap`: max `--content-max` (1440px), centred, side padding `--gutter`. `pl-sec`: hairline
top, `--section-space` vertical padding (96px; 64px at max-width 640px). `pl-head` (+ `pl-head__r`, `pl-head__n`) and `pl-lead`: two-column section head, one
column at 900px. Prefer the `SectionHead` primitive.
`pl-row-in` (+ `pl-row-in--Locked`): 1.4s wash on a row that mounts. `pl-tick`: 0.5s number tick;
key the element on its value so it replays. Both are off under `prefers-reduced-motion`.

## Dashboard-only helpers (`dashboard.css`)

Not shared, listed so you do not reinvent them: `pl-app` (page frame) with `pl-app__main`,
`pl-block` (48px stack gap), `pl-checklist` / `pl-check`, `pl-vault*`, `dash-link` (underlined
in-text link), `dash-cards` (two cards, one column at 900px), `dash-products*` (management list, `dash-products__empty` for its empty note),
`dash-connect__note` (reason under a disabled button), `dash-feed*` (commission feed columns).
Inside `pl-app`, `pl-setup` rows get a 16px gap (the landing keeps 6px).

Dashboard nav: below 1440px the tabs take their own row. At max-width 640px the header packs into
three rows (logo and devnet tag; wallet and Sign out; tabs) and the demo-shop button hides. The tab
row then scrolls sideways; `DashboardFrame` centres the current tab and sets `data-more`
(`start` | `end` | `both`) on `pl-app__tabs`, which fades the edge with tabs out of view.

## React primitives (`components/ui`, import from `@/components/ui`)

| Export | Props | Renders |
|--------|-------|---------|
| `Button` | `variant?: "primary" \| "secondary"` (default primary); `size?: "md" \| "sm" \| "xs"` (default md); `className?`; `children`. With `href`: `external?: boolean`; a path starting `/` renders `next/link`, anything else `<a>` (`external` adds `target="_blank" rel="noreferrer"`). Without `href`: any `<button>` attribute except `className`/`children`; `type` defaults to `"button"`. | `pl-btn` link or button |
| `buttonClass` | `({ variant?, size?, className? }) => string` | The class string, for non-Button elements. |
| `Field` | `id`, `label`, `hint?`, `error?: string \| null`, `suffix?: string`, `children: ReactElement` (the input, with the same `id` and `className="pl-input"`) | `pl-field`; `suffix` wraps in `pl-input-suffix`; `error` has `role="alert"`. The input is cloned with `aria-describedby` pointing at the unit (`${id}-unit`), hint (`${id}-hint`) and error (`${id}-error`) that are shown (added after any `aria-describedby` you pass), and `aria-invalid` while there is an error unless you pass `aria-invalid` yourself. |
| `SectionHead` | `id`, `n?`, `title`, `headline?`, `second?` (muted line), `lead?: ReactNode`, `as?: "h1" \| "h2"` (default h2) | `pl-head`; dashboard pages pass `as="h1"`. |
| `Stat` | `label: ReactNode`, `value: ReactNode`, `unit?: string`, `tone?: string` (class, e.g. `"pollen-text"`) | One `<div>` cell with `dt`/`dd`; render inside `<dl className="pl-stats">`. |
| `Tag` | `children`, `tone?: "pollen" \| "neutral"` (default pollen), `className?` | `pl-tag t-caption` span. |
| `Logo` | none | `Mark` + `pl-wordmark`; put it inside `<a className="pl-logo">`. |
| `Mark` | `size?: number` (default 32), `color?: string` (default `#f5b83d`) | The hexagon-petal SVG (`pl-mark`). |

```tsx
import { Button, Field, SectionHead } from "@/components/ui";

<SectionHead id="budget-title" as="h1" title="Budget" lead="Commissions are paid from USDC you deposit here." />
<Field id="amount" label="Amount" hint="Wallet holds 125 USDC" suffix="USDC">
  <input id="amount" className="pl-input" inputMode="decimal" />
</Field>
<Button variant="secondary" size="sm" href="/demo">Live demo shop</Button>
```

## Rules

1. **Where CSS goes.** A class the landing and the dashboard (or a future page) both use lives in
   `components.css`. A rule only one page uses lives in that page's CSS (`landing.css`,
   `dashboard.css`). Move a rule to `components.css` as soon as a second page needs it, selector
   unchanged.
2. **New shared classes are `.pl`-scoped.** Write a new class in `components.css` as
   `.pl .pl-x` (as `pl-field`, `pl-input`, `pl-notice`, `pl-form`, `pl-switch`, `pl-setup` do), so
   it beats the base resets (`.pl a { color: inherit }`, `.pl p { margin: 0 }`, `.pl h3 { ... }`,
   `.pl ul { padding: 0 }`, all (0,1,1) or more) by specificity instead of by load order. The
   single-class selectors moved from the landing (`pl-btn`, `pl-card`, `pl-tag`, `pl-stats`, ...)
   stay as they are, because changing them risks landing parity. Page rules that style an element
   (`p`, `a`, `li`) inside a class need the `.pl` prefix too (`.pl .dash-products__empty`).
3. **No colour outside `tokens.css`.** Components use `var(--token)`. If a design needs a new
   colour, add the token first. (Two legacy literals remain: `#d8dae6` on `.tile-img` and `#fff`
   on `.pl-nav a.t-nav`; do not copy them.)
4. **Focus ring.** `.pl :focus-visible` in `base.css` draws a 2px pollen outline with a 2px
   offset. Never cancel it with a component `outline: none` unless you re-add a ring.
   `pl-input` shows the pattern: it sets `outline: none` (so the mouse-focus border change is the
   only cue) and then restores `.pl .pl-input:focus-visible { outline: 2px solid var(--pollen); outline-offset: 2px; }`.
   `pl-input-suffix` moves the ring to the wrapper: the inner input gets
   `.pl-input-suffix .pl-input:focus-visible { outline: none }` and the wrapper gets
   `.pl-input-suffix:has(.pl-input:focus-visible) { outline: 2px solid var(--pollen); ... }`, so
   one ring surrounds input plus unit. `pl-switch` sets no `outline` at all, so it inherits the
   base ring.
5. **Dashboard stays calm.** No row slide-in (`pl-row-in`) on the dashboard; a changed figure may
   use `pl-tick`. The money figures are the content.
6. **Status colours** come from `statusTone()` only. `--positive` / `--negative` are for notices
   and form errors.
7. **Reduced motion.** Any new animation must be disabled under `prefers-reduced-motion: reduce`
   (base.css does it for `pl-row-in`, `pl-tick`, and all transitions, pseudo-elements included).
8. **Text links** are not underlined by the base. In running text add `dash-link` (dashboard) or
   style it in the page CSS; the hover state is `opacity: 0.7`.

## How to add a page

1. Add the route under `app/dashboard/<name>/page.tsx` and a tab in `TABS` in
   `app/dashboard/DashboardFrame.tsx`. The frame (nav, `pl-app__main`, footer) is already applied
   by the dashboard layout.
2. **The frame gives no side gutter.** `pl-app__main` has vertical padding only, so wrap the
   page's content in `<div className="pl-wrap">`. Without it the content touches the screen edge.
3. Open with `SectionHead` using `as="h1"`, a unique `id` (used for `aria-labelledby`), a
   `title` and a `lead`.
4. Stack blocks with `pl-block` (48px; 64px with `pl-sec`). Reuse shared classes (`pl-card`,
   `pl-stats`, `pl-rows`, `pl-field`, `pl-notice`) before writing CSS. Page-only rules go in
   `dashboard.css` with a `dash-` prefix.
5. Add the page to `PAGES` in `app/dev/dashboard/page.tsx` so it can be previewed on fixtures.
   The keys today are `overview`, `connect`, `products`, `budget` and `commissions`; a new page
   adds its own key, which is the `?page=` value below.
6. **Check on the fixture preview** (`/dev/dashboard?page=<key>&state=full|new`, development
   only, production answers 404; data from `dashboardFixture` in `lib/client/fixtures.ts`, no
   wallet, devnet or database needed) at **1440 px** and **375 px**. At 1440 check the grid and
   the tab row; at 375 check there is no horizontal page scroll, long shop domains and titles
   wrap, and tap targets stay usable. Check both `state=full` and `state=new` (empty shop).
7. Run `pnpm --filter web exec eslint .`, `pnpm --filter web exec tsc --noEmit` and
   `pnpm --filter web test`; all must be clean.
