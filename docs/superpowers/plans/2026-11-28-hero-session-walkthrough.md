# Hero session walkthrough Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the live `HeroPanel` in the landing hero with an animated example session: Verify, Interview, Check, Paid.

**Architecture:** A pure timeline module (`heroSession.ts`) holds the script and maps elapsed time to a frame; it is unit tested. A client component (`HeroSession.tsx`) runs one timer while on screen, renders the frame with existing panel styles plus new `pl-hs*` classes in `landing.css`, and falls back to a final frame under reduced motion.

**Tech Stack:** Next.js 16 app router, React 19, TypeScript, plain CSS with Polliny tokens, Vitest (node environment).

**Spec:** `docs/superpowers/specs/2026-11-28-hero-session-walkthrough-design.md`

## Global Constraints

- No new dependency; no audio.
- Colours, fonts and radii only from `styles/tokens.css` variables and existing `t-*` classes.
- Every `className` used in `.tsx` must have a rule in a stylesheet (enforced by `test/design-system.test.ts`, "design system class coverage").
- New landing classes use the `pl-hs` prefix and live in `app/(landing)/landing.css` only.
- Panel bar reads "Example session" and "Solana devnet". Wallet `3TRr…z58G`. Reward `+5.00 USDC`.
- Loop length 16 000 ms. Criteria copy: "Ended normally", "At least 5 minutes", "At least 4 answers".
- Copy in sentence case, curly apostrophes, no emoji; rewards never depend on what was said.

## Review Focus

- Long-running tab: frame comes from `elapsed % LOOP_MS`, so the loop never drifts or stalls after many cycles (test in Task 1).
- Reduced motion: no timer starts; the final frame shows all four steps done and the four key lines (test in Task 1 for `FINAL_FRAME`; browser check in Task 2).
- Panel off screen or tab hidden: timer stops and resumes from where it was (browser check in Task 2).
- Phone width 375 px: no horizontal page scroll; rail collapses to numbered dots (browser check in Task 2).
- Screen readers: no `aria-live` on the animated stage, so the loop does not announce every 900 ms (code check in Task 2).

---

### Task 1: Timeline module

**Files:**
- Create: `apps/web/app/(landing)/heroSession.ts`
- Test: `apps/web/test/hero-session.test.ts`

**Interfaces:**
- Produces:
  - `export const LOOP_MS = 16_000`
  - `export type StepIndex = 0 | 1 | 2 | 3`
  - `export type Step = { label: string; start: number; end: number; lines: SessionLine[]; key: string }`
  - `export type SessionLine = { who?: "agent" | "wallet"; text: string; tone?: "ok" | "pollen" }`
  - `export const STEPS: readonly Step[]` (4 steps, contiguous, `STEPS[0].start === 0`, `STEPS[3].end === LOOP_MS`)
  - `export type Frame = { step: StepIndex; shown: number; done: boolean }`
  - `export const LINE_MS = 900`
  - `export function frameAt(ms: number): Frame`
  - `export const FINAL_FRAME: Frame` = `{ step: 3, shown: STEPS[3].lines.length, done: true }`

Script (exact copy; step windows in ms):

| # | label | start–end | lines | key |
|---|-------|-----------|-------|-----|
| 0 | Verify | 0–3000 | "3TRr…z58G signed the challenge" (ok) · "Swapped on Jupiter 41 times, none since March" · "Eligible for this study" (ok) | "Wallet signed, eligible" |
| 1 | Interview | 3000–8500 | agent: "You swapped on Jupiter every week until March. What changed?" · wallet: "Fees got hard to predict. A few swaps cost me more than I expected." · agent: "What would bring you back?" · wallet: "Seeing the real cost before I sign." | "6 min voice interview" |
| 2 | Check | 8500–12500 | "Ended normally" (ok) · "At least 5 minutes" (ok) · "At least 4 answers" (ok) · "Theme: unpredictable fees · “A few swaps cost me more than I expected.” · matched to transcript" | "Criteria met, finding quoted" |
| 3 | Paid | 12500–16000 | "Lock · 4xQe…9mTd" · "Release · 7bVn…2kLs" · "+5.00 USDC to 3TRr…z58G" (pollen) | "+5.00 USDC paid" |

- [ ] **Step 1: Write the failing tests** in `test/hero-session.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { FINAL_FRAME, LINE_MS, LOOP_MS, STEPS, frameAt } from "@/app/(landing)/heroSession";

describe("hero session timeline", () => {
  it("steps tile the loop", () => {
    expect(STEPS.map((s) => s.label)).toEqual(["Verify", "Interview", "Check", "Paid"]);
    expect(STEPS[0].start).toBe(0);
    expect(STEPS[3].end).toBe(LOOP_MS);
    STEPS.slice(1).forEach((s, i) => expect(s.start).toBe(STEPS[i].end));
  });
  it("starts on Verify with one line", () => {
    expect(frameAt(0)).toEqual({ step: 0, shown: 1, done: false });
  });
  it("reveals one line every LINE_MS, capped at the step's lines", () => {
    expect(frameAt(LINE_MS).shown).toBe(2);
    expect(frameAt(2999)).toEqual({ step: 0, shown: 3, done: false });
  });
  it("changes step on the boundary", () => {
    expect(frameAt(3000)).toEqual({ step: 1, shown: 1, done: false });
    expect(frameAt(12_500).step).toBe(3);
    expect(frameAt(LOOP_MS - 1).step).toBe(3);
  });
  it("wraps without drift after many loops", () => {
    expect(frameAt(LOOP_MS * 1000 + 3000)).toEqual(frameAt(3000));
  });
  it("final frame shows every Paid line", () => {
    expect(FINAL_FRAME).toEqual({ step: 3, shown: STEPS[3].lines.length, done: true });
  });
});
```

- [ ] **Step 2: Run** `pnpm --filter web exec vitest run test/hero-session.test.ts` — Expected: FAIL, cannot resolve `heroSession`.
- [ ] **Step 3: Implement `heroSession.ts`** with the script above; `frameAt` takes `ms % LOOP_MS`, finds the step whose window holds it, `shown = min(lines.length, 1 + floor((t - start) / LINE_MS))`, `done: false`.
- [ ] **Step 4: Run** the same command — Expected: 6 tests PASS.
- [ ] **Step 5: Commit** `feat(web): hero session timeline` (stage only the two files).

### Task 2: Hero component, styles, swap-in

**Files:**
- Create: `apps/web/app/(landing)/HeroSession.tsx`
- Modify: `apps/web/app/(landing)/page.tsx` (import line 22; `<HeroPanel />` at line 272)
- Modify: `apps/web/app/(landing)/LiveBlocks.tsx` (delete `HeroPanel`, `HeroBody`, and `Chart` with its helpers if nothing else uses them; keep `LiveMessage`)
- Modify: `apps/web/app/(landing)/landing.css` (new `pl-hs*` block after the `.pl-panel__msg` rule)

**Interfaces:**
- Consumes: `STEPS`, `LOOP_MS`, `frameAt`, `FINAL_FRAME`, `Frame` from Task 1; `Hex` from `./Illustrations`.
- Produces: `export function HeroSession(): JSX.Element` (`"use client"`).

- [ ] **Step 1: Implement `HeroSession`.** Shell: `div.pl-panel` → `div.pl-panel__bar` (`span.pl-panel__brand` with `<Hex size={12} />` "Example session", `span.t-caption.muted` "Solana devnet") → `ol.pl-hs__rail` (four `li` with `data-state="done|current|todo"`, a number badge and the label) → `div.pl-hs__stage`.
  - Stage while running: the current step's first `frame.shown` lines; agent/wallet lines as `p.pl-hs__line` with a `t-caption muted` speaker ("ElevenLabs agent" / "3TRr…z58G"); Interview step shows `div.pl-hs__wave` (CSS-animated bars, `aria-hidden`); `tone` maps to `positive` / `pollen-text`; each new line uses the existing `pl-row-in` class so it slides in.
  - Stage when `frame.done`: `ul.pl-hs__keys` with each step's `key`, the last in `pollen-text`.
  - Timer: `useEffect` starts a 250 ms `setInterval` reading `performance.now()` minus a start mark only while an `IntersectionObserver` reports the root visible and `document.visibilityState === "visible"`; elapsed time pauses while hidden. If `matchMedia("(prefers-reduced-motion: reduce)").matches`, set `FINAL_FRAME` and start nothing. Initial render (server and first client paint) uses `frameAt(0)`.
  - No `aria-live` anywhere in the component.
- [ ] **Step 2: Swap it in.** `page.tsx`: render `<HeroSession />` in place of `<HeroPanel />`, import it from `./HeroSession`, drop `HeroPanel` from the LiveBlocks import. Delete the now-unused code in `LiveBlocks.tsx`.
- [ ] **Step 3: Styles** in `landing.css`: rail as a 4-column grid with hairline dividers, current step `--pollen` badge, done steps a tick on `--secondary-fill`; stage `min-height` fixed so the panel does not jump between steps (size it to the tallest step, Interview); wave bars keyframes; at `max-width: 640px` rail labels hide and badges remain; `prefers-reduced-motion` stops the wave keyframes.
- [ ] **Step 4: Checks.** Run `pnpm --filter web exec vitest run` (all pass, including design-system class coverage), `pnpm --filter web exec eslint "app/(landing)"` (exit 0, no new warnings), `pnpm --filter web exec tsc --noEmit -p .` (no errors outside `.next/`).
- [ ] **Step 5: Browser.** On http://localhost:3200/: watch one full loop at 1440 px (four steps, Paid ends on +5.00 USDC, panel height steady); at 375 px `document.documentElement.scrollWidth === innerWidth` and the rail shows dots; with `colorScheme`/reduced motion emulated (`matchMedia` override or OS setting) the final frame shows four key lines; console has no new errors.
- [ ] **Step 6: Commit** `feat(web): hero shows an example session from interview to payout` (stage the four files).
