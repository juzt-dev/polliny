"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { usdc } from "@/lib/format";
import type { DemoStudy } from "@/lib/research/demo";
import { studyIdFromInvite } from "@/lib/research/invite";
import { ArrowRight } from "./Illustrations";
import { MatchReason, MatchTag, type StudyMatch } from "./MarketCard";

/**
 * What participants can rely on, one short line each; every line is backed by the code
 * (no audio stored, wallets kept out of the analysis, only a challenge signature and a devnet registration).
 */
const TRUST = ["No audio stored", "Your wallet is never used in the analysis", "No spending approval"];

/** A call length as people say it: "1 min", "90 s". */
function callLength(secs: number): string {
  return secs % 60 === 0 ? `${secs / 60} min` : `${secs} s`;
}

const INTRO =
  "Projects list their studies here, or share a private link with their community. You sign with your wallet, talk with an AI interviewer for a few minutes and get paid in USDC on devnet.";

/**
 * The participant entry. On the home page (right under the hero) it carries the demo study, the
 * study-link field and a link to /join. On /join (`page`) it is the intro card, then `children`
 * (the study market), then the study-link field for invite-only studies.
 */
export function JoinStudy({
  demo,
  page = false,
  children,
}: {
  demo: DemoStudy | null;
  page?: boolean;
  children?: ReactNode;
}) {
  if (page) {
    return (
      <section id="join" className="pl-wrap pl-check pl-check--page" aria-labelledby="join-title">
        <div className="pl-card pl-check__card pl-check__card--page">
          <div className="pl-check__intro">
            <span className="t-small muted">For participants</span>
            {/* On /join this card is the page, so its title is the page's h1. */}
            <h1 id="join-title" className="t-title">
              Earn USDC for a few minutes of honest feedback
            </h1>
            <p className="t-body muted">{INTRO}</p>
          </div>
          <Trust />
        </div>
        {children}
        <div className="pl-card pl-join__link">
          <InviteForm />
        </div>
      </section>
    );
  }

  return (
    <section id="join" className="pl-wrap pl-check" aria-labelledby="join-title">
      <div className="pl-card pl-check__card">
        <div className="pl-check__intro">
          <span className="t-small muted">For participants</span>
          <h2 id="join-title" className="t-heading">
            Take part in a study
          </h2>
          <p className="t-body muted">{INTRO}</p>
          <Link href="/join" className="pl-btn pl-btn--secondary pl-join__browse">
            Browse open studies
          </Link>
        </div>

        <div className="pl-check__tool">
          {demo && <DemoCard demo={demo} />}
          <InviteForm />
        </div>

        <Trust />
      </div>
    </section>
  );
}

function Trust() {
  return (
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
  );
}

/** The study-link field: opens /s/<id> from a pasted link, for studies a project shares privately. */
function InviteForm() {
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
    <form className="pl-join__invite" onSubmit={open}>
      <label htmlFor="join-invite" className="t-small-strong">
        Have a study link?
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
  );
}

/**
 * The open demo study: its real reward, rules and places, read from the study itself. On /join,
 * "Check my wallet" scores it like any market card (`match`).
 */
export function DemoCard({ demo, match }: { demo: DemoStudy; match?: StudyMatch }) {
  const full = demo.slotsLeft === 0;
  return (
    <div className="pl-join__demo">
      <div className="pl-join__demo-head">
        <span className="pl-join__tags">
          <span className="pl-tag t-caption">{demo.anyWallet ? "Demo · open to any wallet" : "Demo study"}</span>
          <MatchTag match={match} />
        </span>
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
      <MatchReason match={match} />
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
