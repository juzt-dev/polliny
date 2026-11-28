"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import type { Chip, StepState } from "./stageLogic";

/**
 * Pieces of the participant stage (participant.css, `ps-` classes): the orb, chips, the route
 * the money takes, the step strip, icons, and the small motion hooks the stages share.
 */

/* ---------- Motion hooks ---------- */

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const media = window.matchMedia(REDUCED);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** True when the visitor asked for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

/**
 * How many characters of `text` to show, typed at `cps` characters a second. Starts again when
 * the text changes; shows everything at once under reduced motion.
 */
export function useTyped(text: string, cps: number): number {
  const reduced = useReducedMotion();
  const [typed, setTyped] = useState({ text: "", n: 0 });

  useEffect(() => {
    if (reduced || !text) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const n = Math.min(text.length, Math.floor(((now - t0) / 1000) * cps));
      setTyped((cur) => (cur.text === text && cur.n === n ? cur : { text, n }));
      if (n < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, cps, reduced]);

  if (reduced) return text.length;
  return typed.text === text ? typed.n : 0;
}

/** Counts from zero up to `target` once, easing out, so the amount lands rather than ticks. */
export function useCountUp(target: number, durationMs = 1200): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState<{ target: number; v: number } | null>(null);

  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      setValue({ target, v: target * (1 - Math.pow(1 - p, 3)) });
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, reduced]);

  if (reduced || !value || value.target !== target) return reduced ? target : 0;
  return value.v;
}

/**
 * While `active`, reads live audio levels every frame and writes them to the stage as `--in`
 * and `--out` (0 to 1), so the orb and the mic bars follow real voices without re-rendering.
 */
export function useLevelVars(
  stage: RefObject<HTMLElement | null>,
  read: () => { input: number; output: number },
  active: boolean,
): void {
  useEffect(() => {
    const el = stage.current;
    if (!active || !el) return;
    let frame = 0;
    const tick = () => {
      const { input, output } = read();
      el.style.setProperty("--in", Math.min(1, Math.max(0, input)).toFixed(3));
      el.style.setProperty("--out", Math.min(1, Math.max(0, output)).toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("--in");
      el.style.removeProperty("--out");
    };
  }, [stage, read, active]);
}

/* ---------- Icons ---------- */

const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function MicIcon({ slash = false, size }: { slash?: boolean; size?: number }) {
  return (
    <svg {...stroke} width={size} height={size}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      {slash ? <path className="ps-mic__slash" d="M4 3l16 18" /> : null}
    </svg>
  );
}

export function ListIcon() {
  return (
    <svg {...stroke}>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}

export function OutIcon() {
  return (
    <svg {...stroke}>
      <path d="M7 17L17 7M9 7h8v8" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden>
      <path d="M7 7l10 10M17 7L7 17" />
    </svg>
  );
}

/* ---------- Pieces ---------- */

/** Bars of the mic wave; each bar's --k sets how far it moves with your voice. */
const WAVE = [
  { delay: "0s", k: 0.6 },
  { delay: "-0.3s", k: 0.9 },
  { delay: "-0.6s", k: 1.2 },
  { delay: "-0.15s", k: 1 },
  { delay: "-0.45s", k: 1.3 },
  { delay: "-0.25s", k: 0.8 },
  { delay: "-0.5s", k: 0.5 },
];

export function MicWave() {
  return (
    <span className="ps-mic__wave" aria-hidden>
      {WAVE.map((b, i) => (
        <i key={i} style={{ animationDelay: b.delay, ["--k" as string]: b.k }} />
      ))}
    </span>
  );
}

const SPARKS = [
  [0, -150], [30, -120], [60, -160], [90, -130], [120, -155], [150, -118],
  [180, -148], [210, -125], [240, -160], [270, -122], [300, -152], [330, -128],
];

/** The pollen orb. `sparks` throws a ring of sparks once, when it mounts. */
export function Sphere({ sparks = false }: { sparks?: boolean }) {
  return (
    <div className="ps-sphere" aria-hidden>
      <span className="ps-sphere__glow" />
      <span className="ps-sphere__ring" />
      <span className="ps-sphere__ring" />
      <span className="ps-sphere__core" />
      {sparks ? (
        <span className="ps-sparks">
          {SPARKS.map(([a, d]) => (
            <i key={a} style={{ ["--a" as string]: `${a}deg`, ["--d" as string]: `${d}px` }} />
          ))}
        </span>
      ) : null}
    </div>
  );
}

/** The interview time dial: an arc that fills as the minimum length is reached. */
export function Dial({ fraction, met, children }: { fraction: number; met: boolean; children: ReactNode }) {
  const circumference = 2 * Math.PI * 124;
  return (
    <div className="ps-dial" data-met={met ? "true" : "false"}>
      <svg viewBox="0 0 256 256" aria-hidden>
        <circle className="ps-dial__track" cx="128" cy="128" r="124" />
        <circle
          className="ps-dial__arc"
          cx="128"
          cy="128"
          r="124"
          strokeDasharray={circumference.toFixed(2)}
          strokeDashoffset={(circumference * (1 - fraction)).toFixed(2)}
        />
      </svg>
      {children}
    </div>
  );
}

export function Chips({ chips, label }: { chips: Chip[]; label: string }) {
  return (
    <ul className="ps-chips" aria-label={label}>
      {chips.map((c) => (
        <li key={c.label} data-bad={c.state === "fail" ? "true" : undefined}>
          <span
            className={c.state === "pass" ? "ps-tick" : c.state === "fail" ? "ps-tick ps-tick--bad" : "ps-tick ps-tick--todo"}
          >
            {c.state === "pass" ? <CheckIcon /> : c.state === "fail" ? <CrossIcon /> : null}
          </span>
          <span>
            {c.state === "fail" ? <span className="ps-sr">Not met: </span> : null}
            {c.label}
          </span>
          {c.of ? <span className="ps-v">{c.of}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Where the reward comes from and goes: study budget to your wallet. */
export function MoneyRoute({ wallet, run = true }: { wallet: string; run?: boolean }) {
  return (
    <div className="ps-route" aria-hidden>
      <span className="ps-node">
        <span className="ps-node__icon">
          <svg {...stroke}>
            <rect x="3" y="7" width="18" height="13" rx="2" />
            <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
          </svg>
        </span>
        <span className="ps-node__text">
          <span className="t-small-strong">Study budget</span>
          <span className="t-caption muted">Held for this study</span>
        </span>
      </span>
      <span className="ps-line">
        <span className="ps-line__fill" />
        {run ? <span className="ps-line__run" /> : null}
      </span>
      <span className="ps-node ps-node--to">
        <span className="ps-node__text">
          <span className="t-small-strong">Your wallet</span>
          <span className="t-caption muted mono">{wallet}</span>
        </span>
        <span className="ps-node__icon">
          <svg {...stroke}>
            <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" />
            <path d="M21 10h-5a2 2 0 0 0 0 4h5z" />
          </svg>
        </span>
      </span>
    </div>
  );
}

const STEP_NAMES = ["Agree and connect", "Wallet check", "Interview", "Reward"];

export function Steps({ states }: { states: StepState[] }) {
  return (
    <ol className="ps-steps" aria-label="Your progress">
      {STEP_NAMES.map((name, i) => {
        const state = states[i];
        return (
          <li
            key={name}
            data-state={state === "todo" ? undefined : state}
            aria-current={state === "current" || state === "bad" ? "step" : undefined}
          >
            <div>
              <span className="ps-k">Step {i + 1}</span>
              {name}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** A stage-wide wait line with a small spinner. */
export function Wait({ children }: { children: ReactNode }) {
  return (
    <p className="ps-wait" role="status">
      <i aria-hidden />
      {children}
    </p>
  );
}
