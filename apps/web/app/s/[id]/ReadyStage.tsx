"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ErrorNote } from "@/components/research/bits";
import type { StoredParticipant } from "@/lib/client/research";
import type { PublicCampaign } from "@/lib/research/contract";
import { isAnyWallet } from "@/lib/research/market";
import { shortAddr } from "@/lib/format";
import { Chips, Dial, MicIcon, MicWave, Sphere, useReducedMotion } from "./Stage";
import { formatClock, historyChips, interviewChips, usdcFixed, type Chip } from "./stageLogic";

/** `silent`: sound came in but no voice; `dead`: the browser got only zero samples (a system block). */
type MicState = "off" | "asking" | "listening" | "heard" | "silent" | "dead" | "blocked";

const HEARD_LEVEL = 0.04;
const HEARD_FRAMES = 6;
const LISTEN_MS = 8_000;
const AFTER_HEARD_MS = 1_200;
/** A timer, not animation frames: frames stop while the window is covered, which read as silence. */
const SAMPLE_MS = 30;

/**
 * An optional mic check before the call: listens to the microphone for a few seconds, moves
 * the stage with your voice (`--in`), and says whether anything was heard. Audio stays in
 * the browser.
 */
function useMicCheck(stage: RefObject<HTMLElement | null>, writeLevels: boolean) {
  const [state, setState] = useState<MicState>("off");
  const res = useRef<{ stream: MediaStream; ctx: AudioContext; sampler: number; timer: number } | null>(null);

  const stop = useCallback(() => {
    const r = res.current;
    if (!r) return;
    res.current = null;
    clearInterval(r.sampler);
    clearTimeout(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
    void r.ctx.close().catch(() => undefined);
    stage.current?.style.removeProperty("--in");
  }, [stage]);

  const start = useCallback(async () => {
    stop();
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("blocked");
      return;
    }
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let loud = 0;
    let heard = false;
    let anySignal = false;
    const r = { stream, ctx, sampler: 0, timer: 0 };
    res.current = r;
    setState("listening");

    const tick = () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      if (sum > 0) anySignal = true;
      const rms = Math.sqrt(sum / samples.length);
      if (writeLevels) stage.current?.style.setProperty("--in", Math.min(1, rms * 4).toFixed(3));
      loud = rms > HEARD_LEVEL ? loud + 1 : 0;
      if (!heard && loud >= HEARD_FRAMES) {
        heard = true;
        clearTimeout(r.timer);
        r.timer = window.setTimeout(() => {
          stop();
          setState("heard");
        }, AFTER_HEARD_MS);
      }
    };
    r.sampler = window.setInterval(tick, SAMPLE_MS);
    r.timer = window.setTimeout(() => {
      stop();
      setState(anySignal ? "silent" : "dead");
    }, LISTEN_MS);
  }, [writeLevels, stage, stop]);

  useEffect(() => stop, [stop]);

  return { state, start, stop };
}

const HINT: Record<MicState, string> = {
  off: "Testing your mic is optional. Your browser asks for the microphone when you start.",
  asking: "Allow the microphone in your browser.",
  listening: "Say anything. Nothing is recorded during the test.",
  heard: "",
  silent: "We couldn’t hear anything. Check that the right microphone is selected, then test again.",
  dead: "Your browser gets no sound at all from the microphone. Check that your computer lets the browser use it (on a Mac: System Settings, Privacy & Security, Microphone), restart the browser, then test again.",
  blocked: "Microphone access was blocked. Allow it in your browser’s site settings, then test again.",
};

/** Eligible and ready: the interview stage before the call, with an optional mic check. */
export function ReadyStage({
  campaign,
  participant,
  error,
  onStart,
}: {
  campaign: PublicCampaign;
  participant: StoredParticipant;
  error: string | null;
  onStart: () => void;
}) {
  const stage = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const mic = useMicCheck(stage, !reduced);
  const checking = mic.state === "asking" || mic.state === "listening";
  const a = participant.verify.activity;
  const e = campaign.eligibility;
  const reward = usdcFixed(campaign.rewardUnits);

  const anyWallet = isAnyWallet(e);
  const chips: Chip[] = [...historyChips(a, e), ...interviewChips(null, campaign.completion)];

  function start() {
    mic.stop();
    onStart();
  }

  return (
    <>
      <section
        ref={stage}
        className="ps-stage"
        data-mode={checking ? "check" : "idle"}
        data-levels={checking && !reduced ? "true" : undefined}
        aria-labelledby="ps-ready-title"
      >
        <div className="ps-stage__bar">
          <div>
            <span className="ps-st ps-st--ok">Your wallet can join</span>
            <span className="ps-p muted ps-bar__note">
              <span className="mono">{shortAddr(participant.wallet)}</span>
              {anyWallet ? ", open to any wallet" : `, from its ${a.scannedTxs} most recent ${e.network} transactions`}
            </span>
          </div>
          <div>
            <span className="ps-held num">{reward} USDC for this interview</span>
          </div>
        </div>

        <div className="ps-stage__body">
          <Dial fraction={0} met={false}>
            <Sphere />
          </Dial>
          <p className="ps-status">
            <span className="ps-status__pill" role="status">
              {checking ? "Listening to your mic" : "Polliny is ready"}
            </span>
            <span className="ps-clock muted">0:00 of {formatClock(campaign.completion.minDurationSecs)} min</span>
          </p>
          <div className="ps-caps">
            <div className="ps-caps__line">
              <span className="ps-who" data-who="agent">
                Polliny
              </span>
              <h2 id="ps-ready-title" className="ps-caps__now">
                I’ll ask how you used {e.programLabel} and what changed. Speak freely; there are no right answers.
              </h2>
            </div>
          </div>
          <Chips chips={chips} label="What the reward needs" />

          <div className="ps-act">
            <div className="ps-act__row">
              <button type="button" className="ps-mic" onClick={() => void mic.start()} disabled={checking}>
                <MicIcon />
                <MicWave />
                {mic.state === "heard" || mic.state === "silent" || mic.state === "dead" ? "Test again" : "Test your mic"}
              </button>
              <button type="button" className="pl-btn pl-btn--primary ps-cta" onClick={start}>
                <MicIcon size={18} />
                Start interview
              </button>
            </div>
            {mic.state === "heard" ? (
              <p className="ps-heard ps-enter" role="status">
                We can hear you. You’re ready.
              </p>
            ) : (
              <p className="ps-p muted" role={mic.state === "silent" || mic.state === "dead" || mic.state === "blocked" ? "alert" : undefined}>
                {HINT[mic.state]}
              </p>
            )}
            <ErrorNote text={error} />
          </div>
        </div>
      </section>
      <p className="ps-p muted ps-center">
        Starting holds a place for you while you talk. The interviewer knows only your on-chain history, not your
        name.
      </p>
    </>
  );
}
