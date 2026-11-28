"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { usdc } from "@/lib/format";
import type { DemoStudy } from "@/lib/research/demo";
import { studyIdFromInvite } from "@/lib/research/invite";
import { ArrowRight } from "./Illustrations";

/**
 * What participants can rely on, one short line each; every line is backed by the code
 * (no audio stored, wallets not sent to Claude, only a challenge signature and a devnet registration).
 */
const TRUST = ["No audio stored", "Your wallet is never sent to Claude", "No spending approval"];

/** A call length as people say it: "1 min", "90 s". */
function callLength(secs: number): string {
  return secs % 60 === 0 ? `${secs / 60} min` : `${secs} s`;
}

/**
 * The participant entry, right under the hero. Studies are invite-only: a project shares its study
 * link with its own community. The one exception is the demo study (DEMO_STUDY_ID), open to anyone.
 */
export function JoinStudy({ demo }: { demo: DemoStudy | null }) {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | null>(null);

  function open(event: FormEvent) {
    event.preventDefault();
    const id = studyIdFromInvite(invite);
    if (!id) {
      setError(invite.trim() ? "That is not a Polliny study link. It looks like …/s/ followed by the study id." : "Paste the study link you were sent.");
      return;
    }
    setError(null);
    router.push(`/s/${id}`);
  }

  return (
    <section id="join" className="pl-wrap pl-check" aria-labelledby="join-title">
      <div className="pl-card pl-check__card">
        <div className="pl-check__intro">
          <span className="t-small muted">For participants</span>
          <h2 id="join-title" className="t-heading">
            Take part in a study
          </h2>
          <p className="t-body muted">
            Studies are invite-only: a project shares its study link with its own community. You sign with your wallet,
            talk with Polliny for a few minutes and get paid in USDC on devnet.
          </p>
        </div>

        <div className="pl-check__tool">
          {demo && <DemoCard demo={demo} />}
          <form className="pl-join__invite" onSubmit={open}>
            <label htmlFor="join-invite" className="t-small-strong">
              Got an invite link?
            </label>
            <div className="pl-check__row">
              <input
                id="join-invite"
                className="pl-input t-code-small"
                value={invite}
                onChange={(e) => setInvite(e.target.value)}
                placeholder="Paste your study link"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "join-invite-error" : undefined}
              />
              <button type="submit" className="pl-btn pl-btn--secondary">
                Open study
              </button>
            </div>
            {error && (
              <p id="join-invite-error" className="t-small pl-check__error" role="alert">
                {error}
              </p>
            )}
          </form>
        </div>

        <ul className="pl-check__trust" aria-label="What Polliny keeps">
          {TRUST.map((t) => (
            <li key={t} className="t-small muted">
              <svg viewBox="0 0 16 16" aria-hidden>
                <path d="M4 8.5l2.6 2.5L12 5.5" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The open demo study: its real reward, rules and places, read from the study itself. */
function DemoCard({ demo }: { demo: DemoStudy }) {
  const full = demo.slotsLeft === 0;
  return (
    <div className="pl-join__demo">
      <div className="pl-join__demo-head">
        <span className="pl-tag t-caption">{demo.anyWallet ? "Demo · open to any wallet" : "Demo study"}</span>
        <span className="t-caption muted num">
          {demo.slotsLeft} of {demo.maxParticipants} places left
        </span>
      </div>
      <h3 className="t-subheading">{demo.title}</h3>
      <p className="t-small muted">
        {usdc(demo.rewardUnits)} test USDC for a call of {callLength(demo.minDurationSecs)} or more with at least{" "}
        {demo.minUserTurns} answer{demo.minUserTurns === 1 ? "" : "s"}. Polliny tops up the devnet SOL the one-time
        registration needs.
      </p>
      {full ? (
        <p className="t-small muted">Every place is taken right now. Check back soon.</p>
      ) : (
        <Link href={`/s/${demo.id}`} className="pl-btn pl-btn--primary pl-join__go">
          Try the demo study <ArrowRight />
        </Link>
      )}
    </div>
  );
}
