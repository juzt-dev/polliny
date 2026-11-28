"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/research/bits";
import type { useInterview } from "@/lib/client/researchInterview";
import type { PublicCampaign } from "@/lib/research/contract";
import { Dial, ListIcon, MicIcon, MicWave, Sphere, useLevelVars, useReducedMotion, useTyped } from "./Stage";
import { callProgress, formatClock, usdcFixed } from "./stageLogic";

type Interview = ReturnType<typeof useInterview>;

/** Typing speeds: the interviewer's line follows speech; yours lands as soon as it is transcribed. */
const AGENT_CPS = 15;
const USER_CPS = 60;
const MAX_DOTS = 12;

/** Seconds since the call went live; stops counting when it is no longer live. */
function useCallClock(live: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!live) return;
    const since = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - since) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [live]);
  return elapsed;
}

/** The live voice interview: orb in the time dial, typed captions, answers, and the call dock. */
export function CallStage({ campaign, interview }: { campaign: PublicCampaign; interview: Interview }) {
  const stage = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [showTx, setShowTx] = useState(false);
  const { phase, lines, muted } = interview;
  const live = phase === "live";
  const elapsed = useCallClock(live);
  useLevelVars(stage, interview.levels, live && !reduced);

  const userTurns = lines.filter((l) => l.role === "user").length;
  const progress = callProgress(elapsed, userTurns, campaign.completion);

  const mode =
    phase === "starting" ? "connect" : !live ? "think" : interview.mode === "speaking" ? "speak" : interview.mode === "listening" ? "listen" : "think";
  const status =
    phase === "starting"
      ? "Connecting to Polliny"
      : phase === "ending"
        ? "Ending the call"
        : mode === "speak"
          ? "Polliny is asking"
          : mode === "listen"
            ? muted
              ? "Your mic is muted"
              : "Listening, your turn"
            : "Polliny is thinking";

  const current = lines.at(-1) ?? null;
  const previous = lines.at(-2) ?? null;
  const text = current?.text ?? (phase === "starting" ? "Reserving your place and connecting…" : "");
  const typed = useTyped(text, current?.role === "user" ? USER_CPS : AGENT_CPS);
  const typing = typed < text.length;
  const who = current?.role ?? "agent";

  const dots = Math.min(campaign.completion.minUserTurns, MAX_DOTS);
  const heldUntil = interview.start
    ? new Date(interview.start.reservationExpiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <>
      <section
        ref={stage}
        className="ps-stage"
        data-mode={mode}
        data-levels={live && !reduced ? "true" : undefined}
        aria-label="Voice interview"
      >
        <div className="ps-stage__bar">
          <div>
            {live ? <span className="ps-live">Live</span> : <span className="ps-st ps-st--wait">{status}</span>}
            <span className="ps-clock" aria-label="Call time">
              {formatClock(elapsed)}
            </span>
          </div>
          <div>
            {heldUntil ? <span className="ps-p muted ps-bar__note">Your place is held until {heldUntil}</span> : null}
            <button
              type="button"
              className="ps-quiet"
              aria-expanded={showTx}
              aria-controls="ps-transcript"
              onClick={() => setShowTx((v) => !v)}
              disabled={lines.length === 0}
            >
              <ListIcon />
              {showTx ? "Hide transcript" : "Transcript"}
            </button>
          </div>
        </div>

        <div className="ps-stage__body">
          <Dial fraction={progress.fraction} met={progress.met}>
            <Sphere />
          </Dial>
          <p className="ps-status">
            <span className="ps-status__pill" role="status">
              {status}
            </span>
            <span className="ps-clock muted">
              {formatClock(elapsed)} of {formatClock(campaign.completion.minDurationSecs)} min
            </span>
          </p>

          <div className="ps-caps" aria-live="off">
            <p className="ps-caps__prev">{previous?.text ?? ""}</p>
            <div className="ps-caps__line">
              <span className="ps-who" data-who={who}>
                {who === "agent" ? "Polliny" : "You"}
              </span>
              <p className="ps-caps__now">
                <span>{text.slice(0, typed)}</span>
                {typing ? <span className="ps-caret" aria-hidden /> : null}
                <span className="ps-ghost" aria-hidden>
                  {text.slice(typed)}
                </span>
              </p>
            </div>
          </div>

          <div className="ps-ans">
            <span>
              Answers{" "}
              <b>
                {userTurns} of {campaign.completion.minUserTurns}
              </b>
            </span>
            <ol aria-hidden>
              {Array.from({ length: dots }, (_, k) => (
                <li
                  key={k}
                  data-on={k < userTurns ? "true" : undefined}
                  data-now={k === userTurns && mode === "listen" ? "true" : undefined}
                />
              ))}
            </ol>
            <span className="ps-need">{progress.need}</span>
          </div>
          <ErrorNote text={interview.error} />
        </div>

        <div className="ps-dock">
          <span className="ps-agent">
            <span className="ps-avatar" aria-hidden />
            <span>
              <span className="t-small-strong">Polliny</span>
              <span className="t-caption muted">AI voice interviewer</span>
            </span>
          </span>
          <div className="ps-dock__mid">
            <button
              type="button"
              className="ps-mic"
              aria-pressed={muted}
              onClick={() => interview.setMuted(!muted)}
              disabled={!live}
            >
              <MicIcon slash />
              <MicWave />
              Mute
            </button>
          </div>
          <div className="ps-dock__end">
            <span className="ps-held num">{usdcFixed(campaign.rewardUnits)} USDC held for you</span>
            <button
              type="button"
              className={`pl-btn pl-btn--sm ${progress.met ? "pl-btn--primary" : "pl-btn--secondary"}`}
              onClick={() => void interview.end()}
              disabled={!live}
            >
              {phase === "ending" ? "Ending…" : "End interview"}
            </button>
          </div>
        </div>
      </section>

      {showTx && lines.length > 0 ? (
        <section id="ps-transcript" className="ps-card ps-enter" aria-labelledby="ps-tx-title">
          <div className="ps-card__head">
            <h2 id="ps-tx-title" className="ps-h3">
              Transcript so far
            </h2>
            <span className="ps-p muted">Shared with the sponsor without your name</span>
          </div>
          <Transcript lines={lines} />
        </section>
      ) : null}

      <p className="ps-p muted ps-center">
        The interviewer knows only your verified on-chain history. What you say never changes the reward; only the
        call’s length and number of answers do.
      </p>
    </>
  );
}

export function Transcript({ lines }: { lines: Interview["lines"] }) {
  return (
    <ol className="ps-minutes" aria-label="Transcript">
      {lines.map((l) => (
        <li key={`${l.role}-${l.id}`} data-who={l.role}>
          <span className="ps-who-label">{l.role === "agent" ? "Interviewer" : "You"}</span>
          <span className="ps-said">{l.text}</span>
        </li>
      ))}
    </ol>
  );
}
