"use client";

import { type CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  FINAL_FRAME,
  FINDING_QUOTE,
  type Frame,
  STEPS,
  VOICE_CLIPS,
  VOICE_SECONDS,
  audioFrame,
  callClock,
  countUp,
  frameAt,
  lineStart,
  wordsShown,
} from "./heroSession";
import { Hex } from "./Illustrations";

const SPEAKER = { agent: "Polliny", wallet: "3TRr…z58G" } as const;

/** What the orb is doing; drives every animation in the panel through `data-mode`. */
type Mode = "verify" | "speak" | "listen" | "ended" | "settle" | "paid";

/** Clock resolution; fine enough for the word-by-word captions. */
const TICK_MS = 100;

/** Sparks thrown out by the orb when the reward lands, one every 45°. */
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315];

/** Bars of the participant's microphone level in the dock. */
const MIC = [0, -0.3, -0.6, -0.15, -0.45];

const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeReduce(onChange: () => void) {
  const query = matchMedia(REDUCE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function modeOf(view: Frame): Mode {
  switch (view.step) {
    case 0:
      return "verify";
    case 1:
      return STEPS[1].lines[view.shown - 1].who === "agent" ? "speak" : "listen";
    case 2:
      return "ended";
    default:
      return view.shown >= 3 ? "paid" : "settle";
  }
}

const STATUS: Record<Mode, (view: Frame) => string> = {
  verify: () => "Checking wallet",
  speak: (v) => `Live · ${callClock(v.progress)}`,
  listen: (v) => `Live · ${callClock(v.progress)}`,
  ended: () => `Call ended · ${callClock(1)}`,
  settle: () => "Releasing reward",
  paid: () => "Reward paid",
};

function Tick() {
  return (
    <span className="pl-hs__tick" aria-hidden>
      <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M2.5 6.2 5 8.5l4.5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** The hero product shot: one example session with Polliny, from wallet check to payout, on a loop. */
export function HeroSession() {
  const root = useRef<HTMLDivElement>(null);
  const played = useRef(0); // ms played in earlier runs; a run ends on pause, scroll-away or hidden tab
  const [ms, setMs] = useState(0); // loop clock; only the timer below advances it
  const [paused, setPaused] = useState(false);
  // While the interview plays with sound, the clips drive the frame instead of the loop clock.
  const [voice, setVoice] = useState<{ turn: number; played: number } | null>(null);
  const clips = useRef<HTMLAudioElement[] | null>(null);
  const frame = useRef(0);
  const gap = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const speaking = voice !== null;
  const speakingNow = useRef(false); // `speaking` for listeners that outlive a render
  const unarm = useRef<(() => void) | null>(null);
  useEffect(() => {
    speakingNow.current = speaking;
  }, [speaking]);
  // Server and hydration render as "motion allowed", so the first paint is frameAt(0) everywhere.
  const reduced = useSyncExternalStore(
    subscribeReduce,
    () => matchMedia(REDUCE).matches,
    () => false,
  );

  useEffect(() => {
    const el = root.current;
    if (reduced || paused || speaking || !el) return;
    let onScreen = false;
    let since: number | null = null; // performance.now() when the current run began
    let timer: ReturnType<typeof setInterval> | undefined;

    const tick = () => setMs(played.current + (since === null ? 0 : performance.now() - since));
    const stop = () => {
      if (since === null) return;
      played.current += performance.now() - since;
      since = null;
      clearInterval(timer);
    };
    // Run only while the panel is on screen and the tab is visible; the clock pauses otherwise.
    const sync = () => {
      if (onScreen && document.visibilityState === "visible") {
        if (since === null) {
          since = performance.now();
          timer = setInterval(tick, TICK_MS);
        }
      } else {
        stop();
      }
    };

    const observer = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      sync();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      stop();
    };
  }, [reduced, paused, speaking]);

  // Leaving the page stops the sound.
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(gap.current);
      clips.current?.forEach((a) => a.pause());
    },
    [],
  );

  /** Ends the sound; after the last clip the loop picks up at Check, where the call ends. */
  function stopVoice(finished: boolean) {
    cancelAnimationFrame(frame.current);
    clearTimeout(gap.current);
    clips.current?.forEach((a) => {
      a.onended = null;
      a.pause();
      a.currentTime = 0;
    });
    setVoice(null);
    if (finished) {
      played.current = STEPS[2].start;
      setMs(STEPS[2].start);
    }
  }

  /** Drops the one-time "start on first interaction" listeners, if armed. */
  function disarmAutoplay() {
    unarm.current?.();
    unarm.current = null;
  }

  /**
   * Browsers refuse sound until the visitor interacts with the page. When the autoplay attempt is
   * refused, the silent loop runs and the first pointer, touch or key press anywhere starts the
   * sound. A press on the panel's own Listen or Pause button is left to that button.
   */
  function armAutoplay() {
    disarmAutoplay();
    const events = ["pointerdown", "keydown", "touchend"] as const;
    const onFirst = (e: Event) => {
      disarmAutoplay();
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(".pl-hs__listen, .pl-hs__toggle")) return;
      if (!speakingNow.current) startVoice(false);
    };
    events.forEach((t) => document.addEventListener(t, onFirst, { capture: true }));
    unarm.current = () => events.forEach((t) => document.removeEventListener(t, onFirst, { capture: true }));
  }

  function startVoice(auto: boolean) {
    clips.current ??= VOICE_CLIPS.map((src) => {
      const clip = new Audio(src);
      clip.preload = "auto";
      return clip;
    });
    setPaused(false);
    playTurn(0, auto);
  }

  function playTurn(i: number, auto = false) {
    const list = clips.current;
    if (!list || i >= list.length) {
      stopVoice(true);
      return;
    }
    const clip = list[i];
    clip.currentTime = 0;
    clip.onended = () => {
      cancelAnimationFrame(frame.current);
      setVoice({ turn: i, played: 1 });
      gap.current = setTimeout(() => playTurn(i + 1), 350);
    };
    const follow = () => {
      setVoice({ turn: i, played: clip.duration ? clip.currentTime / clip.duration : 0 });
      frame.current = requestAnimationFrame(follow);
    };
    setVoice({ turn: i, played: 0 });
    clip
      .play()
      .then(() => {
        frame.current = requestAnimationFrame(follow);
      })
      .catch(() => {
        stopVoice(false);
        if (auto) armAutoplay();
      });
  }

  function toggleVoice() {
    disarmAutoplay();
    if (speaking) {
      stopVoice(false);
      return;
    }
    startVoice(false);
  }

  // Sound is on by default: try to start it on arrival. Skipped under reduced motion, where the
  // panel shows its final frame and the voice would set the scenes moving again.
  useEffect(() => {
    if (matchMedia(REDUCE).matches) return;
    const start = setTimeout(() => startVoice(true), 0);
    return () => {
      clearTimeout(start);
      disarmAutoplay();
    };
    // Runs once on mount; startVoice reads refs, so a stale closure is harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = voice ? audioFrame(voice.turn, voice.played) : reduced ? FINAL_FRAME : frameAt(ms);
  const mode = modeOf(view);

  return (
    <div
      className="pl-panel pl-hs"
      ref={root}
      data-mode={mode}
      data-paused={paused || undefined}
      data-voice={speaking || undefined}
    >
      <div className="pl-panel__bar">
        <span className="pl-panel__brand">
          <Hex size={12} />
          Example session
        </span>
        <span className="pl-hs__bar-end">
          <span className="t-caption muted">Solana devnet</span>
          <button
            type="button"
            className="pl-btn pl-btn--secondary pl-btn--xs pl-hs__listen"
            aria-pressed={speaking}
            aria-label={speaking ? "Stop the audio" : "Listen to the example interview"}
            onClick={toggleVoice}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {speaking ? (
                <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none" />
              ) : (
                <>
                  <path d="M2.5 6.2h2.2L8 3.5v9L4.7 9.8H2.5z" />
                  <path d="M10.6 5.6a3.2 3.2 0 0 1 0 4.8M12.6 3.8a5.8 5.8 0 0 1 0 8.4" />
                </>
              )}
            </svg>
            <span className="pl-hs__listen-text">{speaking ? "Stop" : `Listen · 0:${VOICE_SECONDS}`}</span>
          </button>
          {!reduced && (
            <button
              type="button"
              className="pl-btn pl-btn--secondary pl-btn--xs pl-hs__toggle"
              aria-label={paused ? "Play example" : "Pause example"}
              onClick={() => {
                disarmAutoplay();
                if (speaking) stopVoice(false);
                setPaused((p) => !p);
              }}
            >
              <svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor" aria-hidden>
                {paused ? <path d="M3 1.5v9l7.5-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
              </svg>
            </button>
          )}
        </span>
      </div>

      <ol className="pl-hs__steps">
        {STEPS.map((s, i) => {
          const state = view.done || i < view.step ? "done" : i === view.step ? "current" : "todo";
          const fill = state === "done" ? 1 : state === "current" ? view.progress : 0;
          return (
            <li key={s.label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
              <span className="t-caption">{s.label}</span>
              <span className="pl-hs__track" aria-hidden>
                <span className="pl-hs__fill" style={{ transform: `scaleX(${fill})` }} />
              </span>
            </li>
          );
        })}
      </ol>

      <div className="pl-hs__stage">
        <div className="pl-hs__orb" aria-hidden>
          <span className="pl-hs__glow" />
          <span className="pl-hs__ring" />
          <span className="pl-hs__ring" />
          <span className="pl-hs__core" />
          {mode === "paid" &&
            SPARKS.map((a) => <span key={a} className="pl-hs__spark" style={{ "--a": `${a}deg` } as CSSProperties} />)}
        </div>
        <p className="pl-hs__status t-caption num">
          <span className="pl-hs__dot" aria-hidden />
          {STATUS[mode](view)}
        </p>
        <div className="pl-hs__content" key={view.done ? "done" : view.step}>
          <Scene view={view} ms={ms} />
        </div>
      </div>

      <div className="pl-hs__dock">
        <span className="pl-hs__agent">
          <span className="pl-hs__avatar" aria-hidden />
          <span className="pl-hs__agent-name">
            <span className="t-small-strong">Polliny</span>
            <span className="t-caption muted">AI voice interviewer</span>
          </span>
        </span>
        <span className="pl-hs__mic" aria-hidden>
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="4" y="1" width="4" height="7" rx="2" />
            <path d="M2.5 6a3.5 3.5 0 0 0 7 0M6 9.5V11" strokeLinecap="round" />
          </svg>
          {MIC.map((d, i) => (
            <i key={i} style={{ animationDelay: `${d}s` }} />
          ))}
        </span>
        <span className="pl-hs__reward t-caption num" data-paid={mode === "paid" || undefined}>
          5.00 USDC {mode === "paid" ? "paid" : "reserved"}
        </span>
      </div>
    </div>
  );
}

/** The step's own content under the orb. */
function Scene({ view, ms }: { view: Frame; ms: number }) {
  const step = STEPS[view.step];

  if (view.done) {
    return (
      <ul className="pl-hs__checks">
        {STEPS.map((s, i) => (
          <li key={s.label} data-on className={i === STEPS.length - 1 ? "t-small pollen-text" : "t-small"}>
            <Tick />
            {s.key}
          </li>
        ))}
      </ul>
    );
  }

  if (view.step === 0) {
    return (
      <ul className="pl-hs__checks">
        {step.lines.map((line, i) => (
          <li key={line.text} className="t-small" data-on={i < view.shown || undefined}>
            <Tick />
            {line.text}
          </li>
        ))}
      </ul>
    );
  }

  if (view.step === 1) {
    const current = view.shown - 1;
    const line = step.lines[current];
    const prev = step.lines[current - 1];
    const words = line.text.split(" ");
    const n = wordsShown(line.text, view.at - current * step.pace);
    return (
      <div className="pl-hs__captions">
        {prev && (
          <p className="pl-hs__turn t-small" data-past key={`past-${current}`}>
            <span className="pl-hs__speaker t-caption" data-who={prev.who}>
              {SPEAKER[prev.who as keyof typeof SPEAKER]}
            </span>
            {prev.text}
          </p>
        )}
        <p className="pl-hs__turn t-body" key={`now-${current}`}>
          <span className="pl-hs__speaker t-caption" data-who={line.who}>
            {SPEAKER[line.who as keyof typeof SPEAKER]}
          </span>
          <span>
            {words.slice(0, n).join(" ")}
            {n < words.length && <span className="pl-hs__caret" aria-hidden />}
            <span className="pl-hs__ghost"> {words.slice(n).join(" ")}</span>
          </span>
        </p>
      </div>
    );
  }

  if (view.step === 2) {
    const criteria = step.lines.filter((l) => l.who !== "claude");
    const finding = step.lines.find((l) => l.who === "claude");
    return (
      <>
        <ul className="pl-hs__chips">
          {criteria.map((line, i) => (
            <li key={line.text} className="t-caption" data-on={i < view.shown || undefined}>
              <Tick />
              {line.text}
            </li>
          ))}
        </ul>
        {finding && view.shown > criteria.length && (
          <div className="pl-hs__finding">
            <span className="pl-hs__finding-head t-caption">
              <span>Finding, for the sponsor</span>
              <span className="pl-hs__matched">
                <Tick />
                Matched to transcript
              </span>
            </span>
            <span className="t-small-strong">Theme: {finding.text}</span>
            <span className="t-small muted">“{FINDING_QUOTE}”</span>
          </div>
        )}
      </>
    );
  }

  const payout = step.lines.findIndex((l) => l.amount !== undefined);
  const transfers = step.lines.slice(0, payout);
  const amount = step.lines[payout];
  const landed = view.shown > payout;
  return (
    <>
      <ul className="pl-hs__chips">
        {transfers.map((line, i) => {
          const [verb, sig] = line.text.split(" · ");
          return (
            <li key={line.text} className="t-caption" data-on={i < view.shown || undefined}>
              <Tick />
              {verb}
              <span className="t-code-small muted">{sig}</span>
            </li>
          );
        })}
      </ul>
      <p className="pl-hs__amount" data-on={landed || undefined}>
        <span className="t-title num pollen-text">
          +{landed ? countUp(amount.amount ?? 0, ms, lineStart(3, payout)) : "0.00"}
        </span>
        <span className="t-small muted">{amount.text}</span>
      </p>
      <p className="pl-hs__note t-caption muted">Paid for a completed interview, not for what was said.</p>
    </>
  );
}
