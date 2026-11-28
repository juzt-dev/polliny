import Link from "next/link";
import { usdc } from "@/lib/format";
import type { MarketStudy } from "@/lib/research/contract";

/** One study scored by "Check my wallet"; absent when the wallet was not checked against it. */
export type StudyMatch = { eligible: boolean; reasons: string[] };

/** "You qualify" or "Not eligible" after a check; nothing before one. Pollen stays on Start. */
export function MatchTag({ match }: { match?: StudyMatch }) {
  if (!match) return null;
  return match.eligible ? (
    <span className="pl-tag pl-tag--ok t-caption">You qualify</span>
  ) : (
    <span className="pl-tag pl-tag--neutral t-caption">Not eligible</span>
  );
}

/** The first reason a checked wallet does not qualify, in the server's plain words. */
export function MatchReason({ match }: { match?: StudyMatch }) {
  const reason = match && !match.eligible ? match.reasons[0] : undefined;
  return reason ? <p className="t-small muted">{reason}</p> : null;
}

/** A public study on the market: what it pays, how long it takes, who can join, and Start. */
export function MarketCard({ study, match }: { study: MarketStudy; match?: StudyMatch }) {
  const titleId = `market-${study.id}`;
  return (
    <article className="pl-card pl-market__card" aria-labelledby={titleId}>
      <div className="pl-market__head">
        <span className="t-caption muted">{study.programLabel}</span>
        <MatchTag match={match} />
      </div>
      <h3 id={titleId} className="t-subheading">
        {study.title}
      </h3>
      <p className="pl-market__facts t-small">
        <span className="num">{usdc(study.rewardUnits)} test USDC</span>
        <span className="muted">About {study.minutes} min</span>
      </p>
      <p className="t-small muted">{study.rule}</p>
      <MatchReason match={match} />
      <div className="pl-market__foot">
        <span className="t-caption muted num">
          {study.slotsLeft} of {study.maxParticipants} places left
        </span>
        <Link href={`/s/${study.id}`} className="pl-btn pl-btn--primary" aria-describedby={titleId}>
          Start
        </Link>
      </div>
    </article>
  );
}
