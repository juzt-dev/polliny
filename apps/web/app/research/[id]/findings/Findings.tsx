"use client";

import Link from "next/link";
import { useState } from "react";
import { IconDownload } from "@/components/console/icons";
import { ErrorNote, Pill } from "@/components/console/parts";
import { callTime, exportFindings, stamp } from "@/components/console/study";
import { Working } from "@/components/console/wizard";
import { researchApi } from "@/lib/client/research";
import { shortAddr } from "@/lib/format";
import type { Evidence, InterviewRecord, Report, Theme } from "@/lib/research/contract";
import { FINDINGS_AFTER, quoteSpot } from "@/lib/research/interviews";
import { useStudy } from "../StudyFrame";

export function Findings() {
  const { report, list, progress, setReport } = useStudy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = report.campaign;
  const f = report.insights;
  const completed = progress?.completed ?? report.ledger.completedSessions;
  const closed = c.status === "closed";
  const ready = completed >= FINDINGS_AFTER || (closed && completed > 0);

  function write() {
    setBusy(true);
    setError(null);
    researchApi<Report>("POST", `/api/research/campaigns/${c.id}/report`)
      .then(setReport)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not write the findings"))
      .finally(() => setBusy(false));
  }

  const reading = (
    <Working>
      Reading {completed} {completed === 1 ? "transcript" : "transcripts"}…
    </Working>
  );

  if (!f) {
    return (
      <section className="cv-card cv-pad" aria-labelledby="nf-t">
        <h2 id="nf-t" className="cv-h2">
          No findings yet
        </h2>
        {ready ? (
          <>
            <p className="cv-lead">
              {completed} completed {completed === 1 ? "interview is" : "interviews are"} ready to read.
            </p>
            <p className="cv-p muted">
              Polliny groups what people said into themes and checks every quote against its transcript. It takes about
              a minute.
            </p>
            <ErrorNote text={error} />
            <div>
              {busy ? (
                reading
              ) : (
                <button type="button" className="pl-btn pl-btn--primary" onClick={write}>
                  Write findings
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="cv-lead">
              Findings appear after {FINDINGS_AFTER} completed interviews. {completed} so far.
            </p>
            <div
              className="cv-meter cv-meter--short"
              role="img"
              aria-label={`${completed} of ${FINDINGS_AFTER} completed interviews`}
            >
              {completed > 0 ? (
                <span className="cv-m-ink" style={{ width: `${(completed / FINDINGS_AFTER) * 100}%` }} />
              ) : null}
            </div>
            <p className="cv-p muted">
              Themes, quotes and recommendations show up here once enough interviews finish. Share the invite link to
              get more people in.
            </p>
          </>
        )}
      </section>
    );
  }

  const records = new Map((list?.interviews ?? []).map((i) => [i.id, i]));
  const newer = completed - f.transcriptCount;

  return (
    <>
      <section className="cv-card cv-pad" aria-labelledby="sm-t">
        <div className="cv-row cv-row--between">
          <h2 id="sm-t" className="cv-h2">
            Summary
          </h2>
          <div className="cv-actions">
            {busy ? (
              reading
            ) : newer > 0 ? (
              <button type="button" className="pl-btn pl-btn--primary pl-btn--sm" onClick={write}>
                Update findings
              </button>
            ) : (
              <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" disabled>
                Up to date
              </button>
            )}
            <button
              type="button"
              className="cv-quiet"
              onClick={() => exportFindings(c, f, (sid) => records.get(sid)?.wallet)}
            >
              <IconDownload />
              Export findings
            </button>
          </div>
        </div>
        <ErrorNote text={error} />
        <p className="cv-lead">{f.summary}</p>
        <p className="cv-p muted">
          From {f.transcriptCount} of {completed} completed interviews, {stamp(f.generatedAt)}.
          {newer > 0 ? ` ${newer} new since then.` : ""}
        </p>
      </section>

      {f.themes.length > 0 ? (
        <section className="cv-card" aria-labelledby="th-t">
          <div className="cv-card__head">
            <div className="cv-stack cv-stack--4">
              <h2 id="th-t" className="cv-h2">
                Themes
              </h2>
              <p className="cv-p muted">Every quote links to its line in the transcript.</p>
            </div>
          </div>
          {f.themes.map((t) => (
            <ThemeBlock key={t.title} theme={t} of={f.transcriptCount} studyId={c.id} records={records} />
          ))}
        </section>
      ) : null}

      <div className="cv-split cv-split--even">
        <section className="cv-card cv-pad" aria-labelledby="rc-t">
          <h2 id="rc-t" className="cv-h2">
            Recommendations
          </h2>
          <List items={f.recommendations.map((r) => r.text)} empty="No recommendations from these interviews." />
        </section>
        <section className="cv-card cv-pad" aria-labelledby="lm-t">
          <h2 id="lm-t" className="cv-h2">
            On-chain facts and limits
          </h2>
          <List items={[...f.observedFacts, ...f.limitations]} empty="Nothing to note." />
        </section>
      </div>
    </>
  );
}

function List({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="cv-p muted">{empty}</p>;
  return (
    <ul className="cv-plain">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

function ThemeBlock({
  theme: t,
  of,
  studyId,
  records,
}: {
  theme: Theme;
  of: number;
  studyId: string;
  records: Map<string, InterviewRecord>;
}) {
  const [all, setAll] = useState(false);
  const first = t.evidence.find((e) => e.verified) ?? t.evidence[0];
  const shown = all ? t.evidence : first ? [first] : [];
  const share = of > 0 ? Math.min(100, Math.round((t.participantCount / of) * 100)) : 0;
  return (
    <article className="cv-theme">
      <div className="cv-stack cv-stack--12">
        <div className="cv-row">
          <h3 className="cv-h2">{t.title}</h3>
          {t.kind === "hypothesis" ? <Pill tone="off">Hypothesis</Pill> : null}
        </div>
        <p className="cv-p muted">{t.description}</p>
        {shown.map((e, n) => (
          <Quote key={n} evidence={e} studyId={studyId} record={records.get(e.sessionId)} />
        ))}
      </div>
      <div className="cv-count">
        <p className="t-heading cv-tnum">
          {t.participantCount} <span className="muted cv-p">of {of} participants</span>
        </p>
        <div className="cv-bar1" aria-hidden="true">
          <span style={{ width: `${share}%` }} />
        </div>
        {t.evidence.length > 1 ? (
          <button type="button" className="cv-a" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show one quote" : `Show all ${t.evidence.length} quotes`}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function Quote({ evidence: e, studyId, record }: { evidence: Evidence; studyId: string; record?: InterviewRecord }) {
  const spot = record ? quoteSpot(record.transcript, e.quote) : null;
  const at = spot && record?.transcript ? callTime(record.transcript[spot.line].timeInCallSecs) : null;
  const href = `/research/${studyId}/interviews?i=${e.sessionId}${spot ? `#t${spot.line}` : ""}`;
  return (
    <blockquote className="cv-quote">
      “{e.quote}”
      <cite>
        {record ? (
          <Link className="cv-a mono" href={href}>
            {shortAddr(record.wallet)}
          </Link>
        ) : (
          <span>A participant</span>
        )}
        {at ? (
          <>
            <span>at</span>
            <Link className="cv-chip" href={href}>
              {at}
            </Link>
          </>
        ) : null}
        {e.verified ? null : <span className="cv-bad">Not matched to the transcript</span>}
      </cite>
    </blockquote>
  );
}
