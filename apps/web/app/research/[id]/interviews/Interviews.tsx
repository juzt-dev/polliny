"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { IconDownload } from "@/components/console/icons";
import { ErrorNote, LoadError, Note, Pill, Skel } from "@/components/console/parts";
import { InterviewPill, callFacts, callTime, clock, exportTranscript, stamp } from "@/components/console/study";
import { Working } from "@/components/console/wizard";
import { Button } from "@/components/ui";
import { researchApi } from "@/lib/client/research";
import { usdc2 } from "@/lib/format";
import type { Campaign, Insights, InterviewRecord, ReviewItem } from "@/lib/research/contract";
import {
  callLength,
  interviewChecks,
  interviewStatus,
  quoteSpot,
  type InterviewCheck,
  type InterviewStatus,
} from "@/lib/research/interviews";
import { useStudy } from "../StudyFrame";

const FILTER_LABEL: Record<InterviewStatus, string> = {
  running: "Running",
  unclaimed: "Not claimed",
  sending: "Sending",
  paid: "Paid",
  payout_failed: "Failed",
  not_paid: "Not paid",
  ended: "No result",
};
const FILTER_ORDER: InterviewStatus[] = ["paid", "sending", "payout_failed", "unclaimed", "running", "not_paid", "ended"];

export function Interviews() {
  const { report, reload } = useStudy();
  return (
    <>
      {report.reviews.length > 0 ? (
        <ReviewQueue campaignId={report.campaign.id} items={report.reviews} onDecided={reload} />
      ) : null}
      <InterviewList />
    </>
  );
}

function ReviewQueue({
  campaignId,
  items,
  onDecided,
}: {
  campaignId: string;
  items: ReviewItem[];
  onDecided: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = items.filter((item) => item.review.status === "flagged").length;

  async function decide(sessionId: string, decision: "approve" | "reject") {
    setError(null);
    setBusy(true);
    try {
      await researchApi("POST", `/api/research/campaigns/${campaignId}/sessions/${sessionId}/review`, { decision });
      onDecided();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the decision");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cv-card cv-pad" aria-labelledby="cv-review-title">
      <h2 id="cv-review-title" className="cv-h2">
        {pending > 0 ? `${pending} interview${pending === 1 ? "" : "s"} waiting for your decision` : "Reviewed interviews"}
      </h2>
      <p className="cv-p muted">
        These interviews appeared off-topic or could not be checked. Review whether the answers address the study,
        not whether they are positive. Approving allows the participant to claim; rejecting frees the slot.
      </p>
      <ErrorNote text={error} />
      {items.map(({ sessionId, completedAt, review, answers }) => (
        <details key={sessionId} className="cv-ivsec">
          <summary>
            {review.status === "flagged" ? "Waiting" : review.status === "approved" ? "Approved" : "Rejected"}
            {completedAt ? ` · ${stamp(completedAt)}` : ""}
          </summary>
          {review.status === "flagged" ? (
            <>
              {review.reason ? <p className="cv-p"><span className="muted">Check: </span>{review.reason}</p> : null}
              {answers.length > 0 ? (
                <ol className="cv-p">
                  {answers.map((answer, index) => <li key={index}>{answer}</li>)}
                </ol>
              ) : <p className="cv-p muted">No answers available for review.</p>}
              <div className="cv-actions">
                <Button size="sm" disabled={busy} onClick={() => void decide(sessionId, "approve")}>
                  Approve and allow payout
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void decide(sessionId, "reject")}>
                  Reject
                </Button>
              </div>
            </>
          ) : null}
        </details>
      ))}
    </section>
  );
}

function InterviewList() {
  const { report, list, listError, reload, now } = useStudy();
  const params = useSearchParams();
  const [filter, setFilter] = useState<InterviewStatus | "all">("all");
  const article = useRef<HTMLElement>(null);

  if (listError && !list) return <LoadError what="interviews" error={listError} onRetry={reload} />;
  if (!list) return <ListSkeleton />;

  const c = report.campaign;
  const all = list.interviews;
  if (all.length === 0) {
    return (
      <div className="cv-card cv-emptyline">
        No interviews yet. New interviews show up here about a minute after the call ends.
      </div>
    );
  }

  const counts = new Map<InterviewStatus, number>();
  for (const i of all) counts.set(interviewStatus(i), (counts.get(interviewStatus(i)) ?? 0) + 1);
  const shown = filter === "all" ? all : all.filter((i) => interviewStatus(i) === filter);
  const selected = all.find((i) => i.id === params.get("i")) ?? shown[0] ?? all[0];

  return (
    <section className="cv-card" aria-label="Interviews">
      <div className="cv-iv">
        <div className="cv-iv__list">
          <div className="cv-card__head">
            <div className="cv-seg" role="group" aria-label="Filter interviews">
              <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
                All <span className="cv-n">{all.length}</span>
              </button>
              {FILTER_ORDER.filter((s) => counts.has(s)).map((s) => (
                <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)}>
                  {FILTER_LABEL[s]} <span className="cv-n">{counts.get(s)}</span>
                </button>
              ))}
            </div>
          </div>
          <ul>
            {shown.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/research/${c.id}/interviews?i=${i.id}`}
                  scroll={false}
                  aria-current={i.id === selected.id ? "page" : undefined}
                  onClick={() => {
                    if (window.matchMedia("(max-width: 1024px)").matches) {
                      setTimeout(() => article.current?.scrollIntoView({ block: "start" }), 0);
                    }
                  }}
                >
                  <span className="mono">{i.label}</span>
                  <InterviewPill status={interviewStatus(i)} />
                  <span className="cv-sub">{listLine(i, now)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <InterviewDetail ref={article} key={selected.id} campaign={c} interview={selected} insights={report.insights} now={now} />
      </div>
    </section>
  );
}

function listLine(i: InterviewRecord, now: number): string {
  if (interviewStatus(i) === "running") {
    return i.callStarted && i.startedAt ? `Started ${clock(i.startedAt, now)}` : "Joined, call not started";
  }
  const facts = callFacts(i);
  const at = i.completedAt ?? i.startedAt;
  return [facts, at ? clock(at, now) : null].filter(Boolean).join(" · ");
}

function InterviewDetail({
  ref,
  campaign: c,
  interview: i,
  insights,
  now,
}: {
  ref: Ref<HTMLElement>;
  campaign: Campaign;
  interview: InterviewRecord;
  insights: Insights | null;
  now: number;
}) {
  const status = interviewStatus(i);
  const checks = interviewChecks(i, c);
  const facts = callFacts(i);
  const quoted = quotedSpots(i, insights);
  const hasTranscript = (i.transcript?.length ?? 0) > 0;

  // A quote in the findings links to its line (#t12); bring that line into view once it renders.
  useEffect(() => {
    const hash = window.location.hash;
    if (/^#t\d+$/.test(hash)) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <article ref={ref} aria-labelledby="iv-t">
      <div className="cv-card__head cv-card__head--open">
        <div className="cv-stack cv-stack--4">
          <h2 id="iv-t" className="cv-h2 mono">
            {i.label}
          </h2>
          <p className="cv-p muted">{[i.startedAt ? stamp(i.startedAt) : null, facts].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="cv-actions">
          <InterviewPill status={status} />
          {hasTranscript ? (
            <button type="button" className="cv-quiet" onClick={() => exportTranscript(c, i)}>
              <IconDownload />
              Download transcript
            </button>
          ) : null}
        </div>
      </div>

      <StatusSection status={status} interview={i} campaign={c} checks={checks} now={now} />

      <div className="cv-ivsec">
        <div className="cv-row cv-row--between">
          <h3 className="cv-p muted">{i.completion ? "Checks" : "Checks so far"}</h3>
          {i.completion ? (
            <span className="cv-p">
              {checks.filter((k) => k.result === "pass").length} of {checks.length} passed
            </span>
          ) : null}
        </div>
        <ul className="cv-checks">
          {checks.map((k) => (
            <li key={k.rule}>
              <span>{k.rule}</span>
              <span className="cv-v">{k.value}</span>
              <span className="cv-s">
                {k.result === "pass" ? (
                  <Pill tone="ok">Pass</Pill>
                ) : k.result === "fail" ? (
                  <Pill tone="bad">Fail</Pill>
                ) : (
                  <Pill tone="off">Not yet</Pill>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="cv-ivsec">
        <div className="cv-row cv-row--between">
          <h3 className="cv-p muted">Reward</h3>
          <span className="cv-p">{rewardLine(status, i, c)}</span>
        </div>
      </div>

      {hasTranscript ? (
        <>
          <div className="cv-ivsec cv-ivsec--label">
            <h3 className="cv-p muted">Transcript</h3>
          </div>
          <ol className="cv-minutes">
            {(i.transcript ?? []).map((t, n) => (
              <li key={n} id={`t${n}`} data-who={t.role === "agent" ? "ai" : "p"}>
                <time>{callTime(t.timeInCallSecs)}</time>
                <span className="cv-who">{t.role === "agent" ? "Interviewer" : "Participant"}</span>
                <span className="cv-said">{marked(t.message, quoted.get(n))}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      {hasTranscript ? (
        <div className="cv-card__foot">
          <p className="cv-p muted">
            {status === "not_paid" || status === "ended"
              ? "Not used in the findings."
              : quoted.size > 0
                ? "Highlighted lines are quoted in the findings."
                : "Lines quoted in the findings are highlighted here."}
          </p>
        </div>
      ) : null}
    </article>
  );
}

function StatusSection({
  status,
  interview: i,
  campaign: c,
  checks,
  now,
}: {
  status: InterviewStatus;
  interview: InterviewRecord;
  campaign: Campaign;
  checks: InterviewCheck[];
  now: number;
}) {
  const reward = `${usdc2(c.rewardUnits)} USDC`;
  let body: ReactNode = null;
  if (status === "running") {
    const since = i.startedAt ? Math.max(0, (now - Date.parse(i.startedAt)) / 1000) : null;
    body = (
      <>
        <Working>
          {i.callStarted ? `Running now${since !== null ? ` · ${callLength(since)}` : ""}` : "Joined. The call has not started yet."}
        </Working>
        <p className="cv-p muted">
          The checks appear about a minute after the call ends. There is nothing to do yet.
        </p>
      </>
    );
  } else if (status === "not_paid") {
    const missed = checks.filter((k) => k.result === "fail").map((k) => k.rule.toLowerCase());
    body = (
      <Note tone="quiet">
        <b>Not paid.</b> {missed.length > 0 ? `It missed: ${missed.join(", ")}.` : "It did not meet the completion rules."}{" "}
        The place is open again and the budget stays in the study.
      </Note>
    );
  } else if (status === "payout_failed") {
    body = (
      <Note tone="bad">
        <b>The payout did not go through.</b> {i.reward?.error ?? "No reason was recorded."}
      </Note>
    );
  } else if (status === "unclaimed") {
    body = (
      <Note tone="quiet">
        <b>Passed. The reward is not claimed yet.</b> The participant claims {reward} from the interview page.
      </Note>
    );
  } else if (status === "ended") {
    body = (
      <Note tone="quiet">
        <b>No result.</b> The call&apos;s result did not reach Polliny before its time ran out. Nothing was paid and the
        place is open again.
      </Note>
    );
  }
  return body ? <div className="cv-ivsec">{body}</div> : null;
}

function rewardLine(status: InterviewStatus, i: InterviewRecord, c: Campaign): string {
  const r = i.reward;
  // No tx link: a payout signature leads to the participant's wallet. Funds and the public ledger show it.
  const amount = `${usdc2(r?.amountUnits ?? c.rewardUnits)} USDC`;
  switch (status) {
    case "paid":
      return `${amount} paid`;
    case "sending":
      return `${amount} on its way`;
    case "payout_failed":
      return `${amount} not sent`;
    case "unclaimed":
      return `${amount} once claimed`;
    case "running":
      return `Pays ${amount} if the interview passes all four checks`;
    default:
      return "Nothing paid";
  }
}

/** Transcript lines (by index) and the parts of them quoted in the findings. */
function quotedSpots(i: InterviewRecord, insights: Insights | null): Map<number, { start: number; end: number }[]> {
  const out = new Map<number, { start: number; end: number }[]>();
  for (const theme of insights?.themes ?? []) {
    for (const e of theme.evidence) {
      if (e.sessionId !== i.id || !e.verified) continue;
      const spot = quoteSpot(i.transcript, e.quote);
      if (spot) out.set(spot.line, [...(out.get(spot.line) ?? []), spot]);
    }
  }
  return out;
}

function marked(message: string, spots: { start: number; end: number }[] | undefined): ReactNode {
  if (!spots || spots.length === 0) return message;
  const sorted = [...spots].sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const s of sorted) {
    if (s.start < at) continue;
    if (s.start > at) parts.push(message.slice(at, s.start));
    parts.push(
      <mark key={s.start}>
        <span className="cv-sr">Quoted in findings: </span>
        {message.slice(s.start, s.end)}
      </mark>,
    );
    at = s.end;
  }
  parts.push(message.slice(at));
  return parts;
}

function ListSkeleton() {
  return (
    <div className="cv-card cv-pad" aria-busy="true">
      <span className="cv-sr">Loading the interviews…</span>
      <Skel size="md" width={200} />
      <Skel size="lg" />
      <Skel size="lg" />
      <Skel size="lg" />
    </div>
  );
}
