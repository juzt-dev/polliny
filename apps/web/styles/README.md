# Polliny design system

One dark theme, one accent (pollen), PP Neue Montreal, hairlines instead of boxes. The landing
(`/`), the sponsor console (`/research`), the study report (`/research/[id]`) and the participant
portal (`/s/[id]`) build on the same files. `/demo` only redirects to `/`. Read this before
adding a page. You should not need to read `landing.css`.

## Files and load order

`app/layout.tsx` imports the three shared files in this order, and puts `class="pl"` on `<body>`:

| Order | File | Holds |
|-------|------|-------|
| 1 | `styles/tokens.css` | `:root` custom properties (colour, fonts, radius, layout). |
| 2 | `styles/base.css` | Element reset, `.pl` root, links, focus ring, `t-*` type classes, layout helpers (`pl-wrap`, `pl-sec`, `pl-head*`, `pl-lead`), live-motion keyframes. |
| 3 | `styles/components.css` | Shared component classes (below). |
| route | `app/(landing)/landing.css` | Landing-only blocks (hero, logo strip, product shots and floating panel, sponsors and participants, live ledger, step band, illustrations, comparison table, developers, why on chain, FAQ, closing, footer links). Imported by `app/(landing)/page.tsx`. |
| route | `app/research/research.css` | Research-only layout, all `rs-` classes (`rs-app` frame, page stack, cards, `rs-stats`, tables, forms, funding steps, share link, insights, the participant's live call). Imported by `app/research/layout.tsx` and `app/s/layout.tsx`. |
| route | `app/s/participant.css` | Participant-only, all `ps-` classes: the page head and step strip, the reading-page rail, and the stage (pollen orb, time dial, typed captions, call dock, claim route, chips) whose `data-mode` drives the motion. Imported by `app/s/layout.tsx` after `research.css`. |

`test/design-system.test.ts` reads these five CSS files and fails when markup in `app/` or
`components/` uses a `pl-*` or `t-*` class that none of them defines.

Fonts (`app/layout.tsx`): PP Neue Montreal as `--font-neue` (local files in `app/fonts/`), JetBrains
Mono as `--font-jetbrains`. Weights in use: 400, 450 (body), 500 (`pl-wordmark`), 550 (medium).
The partner marks in the landing logo strip, `pl-partner--elevenlabs` included, are SVGs sized by
height. That strip (logos and its caption) is the only place the UI names the vendors behind the
interviewer and the analysis; everywhere else say Polliny, "the interviewer" or "AI interviewer".

**Route CSS persists across client navigation.** Once a route's CSS file has loaded (for example
`landing.css` after a visit to `/`), Next keeps it on the page when you navigate to another
route. So a page's CSS must only target that page's own prefixed classes (`rs-*`, the landing's
block classes), never a shared class or a `t-*` class on its own, or it will restyle other pages
after navigation. A responsive step every page needs goes in `base.css`.

There is no light mode (`color-scheme: dark`).

## Tokens (`tokens.css`)

Pages and components read these names only. No new colour outside this file.

### Colour

| Token | Value | Use |
|-------|-------|-----|
| `--pollen` | `#f5b83d` | The accent: primary button fill, focus ring, switch on, allocated segment of `pl-meter`, live dot. |
| `--pollen-soft` | `#f5b83d38` | Tag background, live-dot halo, row-in wash for `allocated`. |
| `--pollen-text` | `#f5b83d` | Accent as text (allocated amounts, counters, `.s` in code). |
| `--on-pollen` | `#000000` | Text and icons on a pollen fill. |
| `--canvas` | `#111111` | Page ground. Also the `pl-well` fill. |
| `--surface` | `#191919` | Cards, inputs, notices. |
| `--ink` | `#f5f5f5` | Primary text. |
| `--ink-muted` | `#ffffff8e` | Secondary text, labels, placeholders. |
| `--hairline` | `#fcfcfc11` | Dividers and 1px borders. |
| `--fill-subtle` | `#fcfcfc09` | Faint fill (meter track, `pl-cmd` chip, default row-in wash). |
| `--secondary-fill` | `#ffffff14` | Secondary button, neutral tag, switch track. |
| `--secondary-fill-hover` | `#ffffff24` | Secondary button hover. |
| `--shot-ground` | `#141414` | Ground behind product shots (landing). |
| `--illo-1` | `#d8d8d8` | Illustration grey, lightest. |
| `--illo-2` | `#7b7b7b` | Illustration grey, mid. |
| `--illo-3` | `#4a4a4a` | Illustration grey, darkest. |
| `--positive` | `#3dd68c` | Success notices only. |
| `--negative` | `#ef5b5f` | Error notices and form errors only. |
| `--negative-text` | `#ff8a8d` | Error text on the dark ground (console). |
| `--negative-soft` | `#ef5b5f24` | Error wash behind a notice or the wrong-network bar (console). |
| `--edge` | `#ffffff1f` | Quiet 1px outline of a pill or option (console). |
| `--control-edge` | `#ffffff5c` | Outline of inputs and unselected choice pills (console). |
| `--link-underline` | `#ffffff52` | Underline of an inline text link (console). |
| `--scrim` | `#000000b3` | Backdrop behind a dialog (console). |
| `--orb-shade` | `#262626` | Dark end of the wallet orb gradient (console). |
| `--shadow-panel` | `0 30px 80px #0000008c` | The floating landing panel. |

### Type, shape, layout

| Token | Value | Use |
|-------|-------|-----|
| `--font-sans` | `var(--font-neue), "PP Neue Montreal", Inter, system-ui, sans-serif` | All text. |
| `--font-mono` | `var(--font-jetbrains), "JetBrains Mono", ui-monospace, monospace` | Code, addresses (`.mono`, `t-code*`). |
| `--radius-pill` | `1000px` | Buttons, tags. |
| `--radius-card` | `12px` | Cards, inputs, notices. |
| `--radius-control` | `8px` | Defined. No rule reads it. |
| `--radius-chip` | `4px` | Defined. No rule reads it. |
| `--section-space` | `96px`; `64px` at max-width 640px | Vertical padding of `pl-sec`. |
| `--content-max` | `1440px` | Max width of `pl-wrap`. |
| `--gutter` | `80px`; `40px` at max-width 1200px; `16px` at max-width 640px | Side padding of `pl-wrap`. |

Not in `tokens.css` (absent, do not assume): spacing scale, motion and easing tokens. Spacing is
plain px in the CSS. Keyframes live in `base.css`, plus `rs-pulse` (for `rs-orb--speaking`) in
`research.css`.

## Type classes (`base.css`, scoped under `.pl`)

| Class | Size / line | Weight | Letter-spacing | Use |
|-------|-------------|--------|----------------|-----|
| `t-display` | 40 / 48 | 400 | `--tracking-display` (-0.02em) | Display title (landing hero and closing). |
| `t-title` | 30 / 40 | 400 | `--tracking-title` (-0.015em) | Section and page titles (`SectionHead`, research page `<h1>`). |
| `t-heading` | 24 / 32 | 400 | `--tracking-heading` (-0.01em) | Block headings, counters. |
| `t-subheading`, `t-lead` | 20 / 28 | 400 | `--tracking-lead` (-0.005em) | Lead paragraphs. |
| `t-body`, `t-nav` | 16 / 24 | 450 | `--tracking-body` (0) | Body copy, nav links. |
| `t-small` | 14 / 20 | 400 | `--tracking-small` (0.005em) | Secondary copy, rows. |
| `t-small-strong` | 14 / 20 | 550 | `--tracking-small` (0.005em) | Emphasised small text. |
| `t-caption` | 12 / 16 | 450 | `--tracking-caption` (0.02em) | Labels, tags, footnotes. |
| `t-logo` | 18 / 24 | 550 | 0 | Wordmark text size. No markup uses it. |
| `t-num-xl` | 44 / 48 | 400 | `--tracking-display` (-0.02em) | Big figures (tabular). No markup uses it. |
| `t-num-lg` | 24 / 32 | 400 | `--tracking-heading` (-0.01em) | Stat values (tabular). |

Tracking is optical and in em (tokens in `tokens.css`), so it scales with the size: large text
tightens, body text keeps the font's own spacing, small text opens slightly. `.pl` turns on the
font's kerning table (`font-kerning: normal`, `text-rendering: optimizeLegibility`). Components
with their own 14px or 12px text use `--tracking-small` / `--tracking-caption`, never raw px.
| `t-code` | 13 / 20 mono | 450 (inherited) | 0 | Code. |
| `t-code-small` | 12 / 16 mono | 450 (inherited) | 0 | Short wallet addresses, ids, API call names. |

Utilities (also `.pl`-scoped): `muted` (ink-muted), `pollen-text`, `num` (tabular, no wrap),
`mono` (mono font, inherit size). The whole page has tabular figures on `body`.

At max-width 640px `base.css` steps `t-display` down to 32 / 40 and `t-title` to 24 / 32 (tracking
follows in em) on every page, and `--section-space` drops to 64px, so `pl-sec` pads 64px.

## Reward tone rule

A reward's amount reads through one mapping, defined once in `lib/statusTone.ts` and keyed by
the `RewardState` type in `lib/escrow.ts`:

| State | Tone | Class from `statusTone()` | Colour |
|-------|------|---------------------------|--------|
| `allocated` | `pollen-text` | `pollen-text` | `--pollen-text` |
| `paid` | `ink` | none (default text) | `--ink` |
| `unavailable` | `muted` | `muted` | `--ink-muted` |

The landing turns a database reward status into a `RewardState` with `CHAIN_STATE` in
`app/(landing)/LiveBlocks.tsx`: `allocating` and `allocated` become `allocated`, `paid` stays
`paid`, and `failed` becomes `unavailable`.

```tsx
import { statusTone } from "@/lib/statusTone";
<span className={statusTone(CHAIN_STATE[r.status])}>{usdc(r.amountUnits)}</span>
```

`--positive` and `--negative` are only for transaction notices and form errors, never for reward
rows. The dot in `pl-feed__kind` takes the state as a class (`<i className="allocated">`).
`allocated` draws a pollen dot, `unavailable` a muted one, and `paid` keeps the
default ink dot. `pl-row-in--allocated` washes a new allocated row in `--pollen-soft`. Other rows
get the default `--fill-subtle` wash.

The research pages show a state as a `Tag` through `StatusPill` in
`components/research/bits.tsx`. It uses the pollen tag for `live`, `paid`, `completed` and
`allocated`, and the neutral tag for every other state.

## Shared classes (`components.css`)

Classes moved from the landing keep their original single-class selectors (landing parity).
Newer ones are written `.pl .pl-x` (see Rules). Markup shown is minimal.

### Card and link

`pl-card`: surface panel, 12px radius.
`pl-tlink`: inline text link with a 14px trailing icon.

```html
<section class="pl-card">...</section>
<a class="t-body pl-tlink" href="/research">Open the sponsor console <svg>...</svg></a>
```

### Buttons

`pl-btn`: 48px pill, 14px/550. Variants `pl-btn--primary` (pollen fill) and `pl-btn--secondary`
(translucent fill). Sizes `pl-btn--sm` (36px) and `pl-btn--xs` (28px). Default size has no class.
`disabled` or `aria-busy="true"` dims to 0.4 and turns hover feedback off. `pl-btns` is a wrapping
row with 12px gap.

```html
<div class="pl-btns">
  <a class="pl-btn pl-btn--primary" href="/research">Start a study</a>
  <a class="pl-btn pl-btn--secondary" href="#how">See how it works</a>
</div>
```

### Form fields and notices

`pl-field` (+ `__label`, `__hint`, `__error`): label, optional hint, control, optional error.
`pl-input`: 48px input on surface, hairline border, pollen border on focus. Inside a `pl-card`, `pl-input` and `pl-input-suffix` fill with `--canvas` instead (the inner input of a suffix box stays transparent).
`pl-input-suffix`: wrapper that puts a unit (days, USDC) inside the same box as the input.
`pl-form`: stacked form with 24px gap. `pl-form__row`: two columns from 640px.
`pl-notice` + `--ok` / `--error` / `--pending`: left-ruled strip for results.

```html
<form class="pl-form">
  <div class="pl-form__row">
    <div class="pl-field">
      <label class="pl-field__label" for="rs-days">Inactive for</label>
      <div class="pl-input-suffix">
        <input id="rs-days" class="pl-input" inputmode="numeric" />
        <span class="muted">days</span>
      </div>
    </div>
    <div class="pl-field">
      <label class="pl-field__label" for="rs-limit">Transactions scanned per wallet</label>
      <p class="pl-field__hint">Higher is more complete but slower.</p>
      <input id="rs-limit" class="pl-input" inputmode="numeric" />
    </div>
  </div>
  <p class="pl-notice pl-notice--error" role="alert">Paste at least one wallet address</p>
</form>
```

### Switch

`pl-switch`: checkbox drawn as a 36x20 track with a 16px knob. Use
`<input type="checkbox" role="switch">`. No page uses it.

```html
<input type="checkbox" role="switch" class="pl-switch" checked aria-label="..." />
```

### Setup list

`pl-setup`: numbered steps with pollen counters and hairline rows (landing Developers in
`app/(landing)/AgentPanel.tsx`, study funding steps in `components/research/FundingPanel.tsx`).
Put an `<h3>` in each `<li>`. `pl-cmd` is an inline command chip. The funding steps add
`rs-steps`, which puts an action button to the right of each step.

```html
<ol class="pl-setup">
  <li><h3 class="t-body">Make a devnet wallet</h3><code class="pl-cmd">solana-keygen new -o ~/polliny-sponsor.json</code></li>
</ol>
```

### Announcement, nav and logo

`pl-announce`: centred strip above the nav. `pl-livedot`: 6px pollen dot with halo.
`pl-nav`: flex nav row (`pl-nav__links`, `pl-nav__end`, which keeps to the right). At max-width
1024px `pl-nav__links` hides and `pl-menu` shows. `pl-menu` is a `<details>` whose `summary` is a
small secondary button and whose `pl-menu__panel` drops under the bar. `app/(landing)/NavMenu.tsx`
renders it and closes it on a link, Escape or an outside click. At max-width 640px the end
group's text link and primary button hide too, and the panel adds its `pl-menu__extra` links.

The research pages use `ResearchShell` (`components/research/Shell.tsx`). It puts its links in
`rs-app__nav` instead of `pl-nav__links`, so they never collapse into a menu. At max-width 640px
`rs-app__nav` moves to its own full-width row below the logo and the devnet tag.

`pl-logo`: lockup wrapper. `pl-logo--sm` is the comparison-table header size. `pl-mark` and
`pl-wordmark` are the two parts (use the `Logo` primitive instead of writing these).

```html
<header class="pl-wrap pl-nav">
  <a class="pl-logo" href="/" aria-label="Polliny home">...</a>
  <nav class="pl-nav__links" aria-label="Site"><a class="t-nav" href="#sides">Sponsors</a></nav>
  <div class="pl-nav__end">...</div>
</header>
```

### Tag, well, rows, dots, meter

`pl-tag`: pollen pill. `pl-tag--neutral`: grey pill. `pl-well` (+ `pl-well__top`): canvas-coloured
inset panel. `pl-rows`: label-left, value-right rows split by hairlines. `pl-dot` +
`pl-dot--free` / `pl-dot--locked`: 8px legend square. It only takes its size as a flex item, so
use it inside a `pl-rows` row (an `<i>` elsewhere stays inline and collapses). `pl-meter`:
two-segment bar, first span ink (free), last span pollen (allocated).

```html
<div class="pl-well">
  <div class="pl-well__top"><span class="t-small muted">Featured study vault</span><span class="t-body num">100 USDC</span></div>
  <div class="pl-meter" role="img" aria-label="60 USDC free, 40 USDC allocated"><span style="flex-grow:600"></span><span style="flex-grow:400"></span></div>
  <ul class="pl-rows">
    <li><span class="t-small muted"><i class="pl-dot pl-dot--free"></i>Free for new rewards</span><span class="t-small num">60</span></li>
  </ul>
</div>
```

### Ledger feed row

`pl-feed`: five-column reward row (state, wallet, amount, detail, transaction links). At 900px it
becomes three columns. Parts: `pl-feed__kind` (state dot `<i class="allocated|unavailable">`),
`__amt`, `__detail`, `__links`, `__empty`. The landing's live ledger in
`app/(landing)/LiveBlocks.tsx` renders it.

```html
<ul>
  <li class="pl-feed pl-row-in pl-row-in--allocated">
    <span class="pl-feed__kind"><i class="allocated" aria-hidden></i>Allocated</span>
    <span>Reward <span class="t-code-small">7xKX…gAsU</span></span>
    <span class="pl-feed__amt pollen-text">5.00 USDC</span>
    <span class="pl-feed__detail muted">Allocated, release pending</span>
    <span class="pl-feed__links"><a href="...">Lock</a></span>
  </li>
</ul>
```

### Stat band

`pl-stats`: hairline grid of five cells (3 at 1200px, 2 at 640px). Each direct `<div>` is a cell.
A last cell that would sit alone with empty space beside it spans the rest of its row.
Use `dl` with the `Stat` primitive. Research cards use `rs-stats` instead (auto-fit columns,
160px minimum) with the `Figure` cell from `components/research/bits.tsx`.

```html
<dl class="pl-stats">
  <div><dt class="t-caption muted">Rewards paid</dt><dd class="t-num-lg">12</dd></div>
</dl>
```

### Step band

`pl-band` (4 columns, 2 at 1200px, 1 at 640px) of `pl-cell` items with `pl-cell__text` and
`pl-cell__fig`. The first cell sits on `--surface`.

```html
<ol class="pl-band">
  <li class="pl-cell"><div class="pl-cell__text">...</div><div class="pl-cell__fig">...</div></li>
</ol>
```

### Code card

`pl-code` with `pl-code__bar` (title row) and a `<pre>`. Wrap it in `pl-card`. Inside `<pre>`,
`.k` is ink and `.s` is pollen. A copy button is a separate component (`components/CopyButton`),
not a class here.

```html
<div class="pl-card pl-code">
  <div class="pl-code__bar"><span class="t-caption muted">POST /api/research/analyze</span></div>
  <pre><span class="k">"inactivityDays"</span>: 30</pre>
</div>
```

### Footer base row

`pl-foot__base`: top-ruled row, wraps, stacks at 640px.
`pl-foot__net`: network note with a live dot.

```html
<footer class="pl-wrap">
  <div class="pl-foot__base">
    <p class="t-caption muted">© 2026 Polliny</p>
    <p class="pl-foot__net t-caption"><span class="pl-livedot" aria-hidden></span>Rewards in devnet test USDC. No real money moves.</p>
  </div>
</footer>
```

### Layout and motion (`base.css`)

`pl-wrap`: max `--content-max` (1440px), centred, side padding `--gutter`. `pl-sec`: hairline
top, `--section-space` vertical padding (96px; 64px at max-width 640px). `pl-head` (+ `pl-head__r`, `pl-head__n`) and `pl-lead`: two-column section head, one
column at 900px. Prefer the `SectionHead` primitive.
`pl-row-in` (+ `pl-row-in--allocated`): 1.4s wash on a row that mounts. `pl-tick`: 0.5s number
tick. Key the element on its value so it replays. Both are off under `prefers-reduced-motion`.

## Research-only helpers (`research.css`)

Not shared, listed so you do not reinvent them: `rs-app` (page frame) with `rs-app__nav`,
`rs-app__end` and `rs-app__main`, `rs-page` (32px stack gap), `rs-narrow` (880px column, used by
the participant portal), `rs-back` (muted back link), `rs-page-title`, `rs-card` (+ `--ok`,
`--off`, `__head`), `rs-stats` with `rs-stat__note`, `rs-facts`, `rs-table` in `rs-table-scroll`,
`rs-steps` (funding steps on `pl-setup`), `rs-share`, `rs-reward`, `rs-orb` and `rs-transcript`
(participant's live call). Every rule there targets an `rs-` class.

## React primitives (`components/ui`, import from `@/components/ui`)

| Export | Props | Renders |
|--------|-------|---------|
| `Button` | `variant?: "primary" \| "secondary"` (default primary); `size?: "md" \| "sm" \| "xs"` (default md); `className?`; `children`. With `href`: `external?: boolean`; a path starting `/` renders `next/link`, anything else `<a>` (`external` adds `target="_blank" rel="noreferrer"`). Without `href`: any `<button>` attribute except `className`/`children`; `type` defaults to `"button"`. | `pl-btn` link or button |
| `buttonClass` | `({ variant?, size?, className? }) => string` | The class string, for non-Button elements. |
| `Field` | `id`, `label`, `hint?`, `error?: string \| null`, `suffix?: string`, `children: ReactElement` (the input, with the same `id` and `className="pl-input"`) | `pl-field`; `suffix` wraps in `pl-input-suffix`; `error` has `role="alert"`. The input is cloned with `aria-describedby` pointing at the unit (`${id}-unit`), hint (`${id}-hint`) and error (`${id}-error`) that are shown (added after any `aria-describedby` you pass), and `aria-invalid` while there is an error unless you pass `aria-invalid` yourself. |
| `SectionHead` | `id`, `n?`, `title`, `headline?`, `second?` (muted line), `lead?: ReactNode`, `as?: "h1" \| "h2"` (default h2) | `pl-head`. The sponsor console passes `as="h1"`. |
| `Stat` | `label: ReactNode`, `value: ReactNode`, `unit?: string`, `tone?: string` (class, e.g. `"pollen-text"`) | One `<div>` cell with `dt`/`dd`; render inside `<dl className="pl-stats">`. |
| `Tag` | `children`, `tone?: "pollen" \| "neutral"` (default pollen), `className?` | `pl-tag t-caption` span. |
| `Logo` | none | `Mark` + `pl-wordmark`; put it inside `<a className="pl-logo">`. |
| `Mark` | `size?: number` (default 32), `color?: string` (default `#f5b83d`) | The hexagon-petal SVG (`pl-mark`). |

```tsx
import { Button, Field, SectionHead } from "@/components/ui";

<SectionHead id="rs-console-title" as="h1" title="Research console" lead="Analyze a cohort of wallets on-chain, let Polliny draft a study, fund the rewards in escrow and share the interview link with your community." />
<Field id="rs-days" label="Inactive for" suffix="days">
  <input id="rs-days" className="pl-input" inputMode="numeric" />
</Field>
<Button variant="secondary" size="sm" onClick={() => void load()}>Refresh vault</Button>
```

## Rules

1. **Where CSS goes.** A class the landing and the research pages (or a future page) both use
   lives in `components.css`. A rule only one page uses lives in that page's CSS (`landing.css`,
   `research.css`). Move a rule to `components.css` as soon as a second page needs it, selector
   unchanged.
2. **New shared classes are `.pl`-scoped.** Write a new class in `components.css` as
   `.pl .pl-x` (as `pl-field`, `pl-input`, `pl-notice`, `pl-form`, `pl-switch`, `pl-setup` do), so
   it beats the base resets (`.pl a { color: inherit }`, `.pl p { margin: 0 }`, `.pl h3 { ... }`,
   `.pl ul { padding: 0 }`, all (0,1,1) or more) by specificity instead of by load order. The
   single-class selectors moved from the landing (`pl-btn`, `pl-card`, `pl-tag`, `pl-stats`, ...)
   stay as they are, because changing them risks landing parity. Page rules that style an element
   (`p`, `a`, `li`) inside a class need the `.pl` prefix too (`.pl .rs-studies a`).
3. **No colour outside `tokens.css`.** Components use `var(--token)`. If a design needs a new
   colour, add the token first. One legacy literal remains, `#fff` on `.pl-nav a.t-nav`. Do not
   copy it.
4. **Focus ring.** `.pl :focus-visible` in `base.css` draws a 2px pollen outline with a 2px
   offset. Never cancel it with a component `outline: none` unless you re-add a ring.
   `pl-input` shows the pattern: it sets `outline: none` (so the mouse-focus border change is the
   only cue) and then restores `.pl .pl-input:focus-visible { outline: 2px solid var(--pollen); outline-offset: 2px; }`.
   `pl-input-suffix` moves the ring to the wrapper: the inner input gets
   `.pl-input-suffix .pl-input:focus-visible { outline: none }` and the wrapper gets
   `.pl-input-suffix:has(.pl-input:focus-visible) { outline: 2px solid var(--pollen); ... }`, so
   one ring surrounds input plus unit. `pl-switch` sets no `outline` at all, so it inherits the
   base ring.
5. **Research pages stay calm.** No row slide-in (`pl-row-in`) on the console, the report or the
   portal. A changed figure may use `pl-tick`. The money figures are the content.
6. **Reward amount colours** come from `statusTone()` only. `--positive` and `--negative` are for
   notices and form errors.
7. **Reduced motion.** Any new animation must be disabled under `prefers-reduced-motion: reduce`.
   `base.css` does it for `pl-row-in`, `pl-tick`, and all transitions, pseudo-elements included.
   `research.css` does it for `rs-orb--speaking`.
8. **Text links** are not underlined by the base. In running text, style the link in the page
   CSS, as `research.css` does for `.pl .rs-table a` and `.pl .rs-reward a`. The hover state is
   `opacity: 0.7`.

## How to add a research page

1. Add the route under `app/research/<name>/page.tsx`. `app/research/layout.tsx` already wraps
   it in `ResearchShell` (nav with the **Studies** link, `rs-app__main`, footer) and imports
   `research.css`. A page for participants goes under `app/s/`, whose layout renders the same
   shell without the **Studies** link.
2. **The frame gives no side gutter.** `rs-app__main` has vertical padding only, so wrap the
   page's content in `<div className="pl-wrap rs-page">`. Without `pl-wrap` the content touches
   the screen edge. Add `rs-narrow` for a single 880px column.
3. Open with `SectionHead` using `as="h1"`, a unique `id` (used for `aria-labelledby`), a
   `title` and a `lead`.
4. Reuse shared classes (`pl-card`, `pl-stats`, `pl-rows`, `pl-field`, `pl-notice`) and the
   research cards (`rs-card`, `rs-stats`) before writing CSS. Page-only rules go in
   `research.css` with an `rs-` prefix.
5. Check the page at **1440 px** and **375 px**. At 375 check that there is no horizontal page
   scroll, that long wallet addresses and titles wrap, and that tap targets stay usable. No
   fixture preview route exists.
6. Run `pnpm --filter web exec eslint .`, `pnpm --filter web exec tsc --noEmit` and
   `pnpm --filter web test`. All must be clean.
