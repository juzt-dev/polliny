"use client";

import Link from "next/link";
import { IconExternal } from "@/components/console/icons";
import { LoadError, Note, Skel } from "@/components/console/parts";
import {
  FinalCard,
  InterviewPill,
  InviteUrl,
  ProgressCard,
  ShareCard,
  callFacts,
  clock,
  returnedUnits,
} from "@/components/console/study";
import { explorerTx, shortAddr, usdc2 } from "@/lib/format";
import type { InterviewRecord } from "@/lib/research/contract";
import { FINDINGS_AFTER, callLength, interviewStatus } from "@/lib/research/interviews";
import { useStudy } from "./StudyFrame";

const LATEST = 5;

export function Overview() {
  const { report, list, listError, progress, full, reload, closedTx } = useStudy();
  const c = report.campaign;

  if (listError && !list) return <WithoutInterviews error={listError} onRetry={reload} />;
  if (!list || !progress) return <OverviewSkeleton />;

  const closed = c.status === "closed";
  const started = list.interviews.filter((i) => i.callStarted).length;

  if (!closed && list.interviews.length === 0) {
    return (
      <>
        <Note role="status">
          <b>Your study is live.</b> Post the invite link where your users are. You pay only when someone completes an
          interview.
        </Note>
        <ShareCard campaign={c} />
        <div className="cv-split cv-split--even">
          <ProgressCard campaign={c} progress={progress} />
          <section className="cv-card cv-pad" aria-labelledby="fd-t">
            <h2 id="fd-t" className="cv-p muted">
              Findings
            </h2>
            <p className="t-body muted">Findings appear after {FINDINGS_AFTER} completed interviews.</p>
          </section>
        </div>
        <section className="cv-sec" aria-labelledby="li-t">
          <div className="cv-sec__head">
            <h2 id="li-t" className="cv-h2">
              Latest interviews
            </h2>
          </div>
          <div className="cv-card cv-emptyline">
            No interviews yet. New interviews show up here about a minute after the call ends.
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      {closed ? (
        <Note tone="quiet" role={closedTx === undefined ? undefined : "status"}>
          <b>This study is closed.</b> {usdc2(returnedUnits(progress), "down")} USDC went back to your vault. Interviews
          and findings stay here.
          {closedTx ? (
            <>
              {" "}
              <a className="cv-a" href={explorerTx(closedTx)} target="_blank" rel="noreferrer">
                View transaction
                <IconExternal />
              </a>
            </>
          ) : null}
        </Note>
      ) : full ? (
        <Note tone="quiet">
          <b>
            All {progress.max} {progress.max === 1 ? "place is" : "places are"} taken.
          </b>{" "}
          The invite link no longer lets people join. Read the findings once the last interviews finish.
        </Note>
      ) : null}
      <div className="cv-split cv-split--even">
        {closed ? <FinalCard progress={progress} /> : <ProgressCard campaign={c} progress={progress} />}
        <div className="cv-stack cv-stack--24">
          {closed ? null : (
            <InviteCard
              id={c.id}
              full={full}
              listed={c.visibility === "public"}
              people={`${list.people.signedIn} signed in, ${list.people.qualified} qualified, ${started} started.`}
            />
          )}
          <FindingsSoFar completed={progress.completed} closed={closed} />
        </div>
      </div>
      <LatestInterviews interviews={list.interviews.slice(0, LATEST)} />
    </>
  );
}

/** The interviews failed to load: what comes from the study itself still shows. */
function WithoutInterviews({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { report } = useStudy();
  const c = report.campaign;
  const closed = c.status === "closed";
  return (
    <div className="cv-split cv-split--even">
      <LoadError what="interviews and budget" error={error} onRetry={onRetry} partial />
      <div className="cv-stack cv-stack--24">
        {closed ? null : <InviteCard id={c.id} full={false} listed={c.visibility === "public"} />}
        <FindingsSoFar completed={null} closed={closed} />
      </div>
    </div>
  );
}

function InviteCard({ id, full, listed, people }: { id: string; full: boolean; listed: boolean; people?: string }) {
  return (
    <section className={full ? "cv-card cv-pad cv-dim" : "cv-card cv-pad"} aria-labelledby="ln-t">
      <div className="cv-stack cv-stack--4">
        <h2 id="ln-t" className="cv-p muted">
          Invite link
        </h2>
        <p className="cv-p">
          {full ? "Closed to new people." : "Post it where your users are."}
          {people ? ` ${people}` : null}
        </p>
      </div>
      <div className="cv-link">
        <InviteUrl id={id} />
      </div>
      {listed ? <p className="cv-p muted">Also listed on the study market.</p> : null}
    </section>
  );
}

/** `completed` is null while the interviews are unknown (they failed to load). */
function FindingsSoFar({ completed, closed }: { completed: number | null; closed: boolean }) {
  const { report } = useStudy();
  const c = report.campaign;
  const f = report.insights;
  const ready = completed !== null && (completed >= FINDINGS_AFTER || (closed && completed > 0));
  return (
    <section className="cv-card cv-pad" aria-labelledby="fd-t">
      <div className="cv-stack cv-stack--8">
        <h2 id="fd-t" className="cv-p muted">
          {f ? "Findings so far" : "Findings"}
        </h2>
        <p className={f ? "t-body" : "t-body muted"}>
          {f
            ? f.summary
            : ready
              ? `${completed} completed ${completed === 1 ? "interview is" : "interviews are"} ready to read.`
              : `Findings appear after ${FINDINGS_AFTER} completed interviews.${completed === null ? "" : ` ${completed} so far.`}`}
        </p>
      </div>
      {f || ready ? (
        <div className="cv-push">
          <Link className="cv-a" href={`/research/${c.id}/findings`}>
            {f ? "Read the findings" : "Write the findings"}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

function LatestInterviews({ interviews }: { interviews: InterviewRecord[] }) {
  const { report, now } = useStudy();
  const id = report.campaign.id;
  return (
    <section className="cv-sec" aria-labelledby="li-t">
      <div className="cv-sec__head">
        <h2 id="li-t" className="cv-h2">
          Latest interviews
        </h2>
        <Link className="cv-a" href={`/research/${id}/interviews`}>
          All interviews
        </Link>
      </div>
      <div className="cv-scroll">
        <table className="cv-table">
          <thead>
            <tr>
              <th scope="col">Participant</th>
              <th scope="col">Status</th>
              <th scope="col" className="cv-r cv-col-opt">
                Length
              </th>
              <th scope="col" className="cv-r cv-col-opt">
                Answers
              </th>
              <th scope="col" className="cv-r">
                When
              </th>
            </tr>
          </thead>
          <tbody>
            {interviews.map((i) => {
              const status = interviewStatus(i);
              const when =
                status === "running"
                  ? i.startedAt
                    ? `Started ${clock(i.startedAt, now)}`
                    : "Starting"
                  : i.completedAt
                    ? clock(i.completedAt, now)
                    : "—";
              return (
                <tr key={i.id}>
                  <td className="mono">
                    <Link
                      className="cv-stretch"
                      href={`/research/${id}/interviews?i=${i.id}`}
                      aria-label={`Interview with ${i.wallet}${callFacts(i) ? `, ${callFacts(i)}` : ""}`}
                    >
                      {shortAddr(i.wallet)}
                    </Link>
                  </td>
                  <td>
                    <InterviewPill status={status} />
                  </td>
                  <td className="cv-r cv-col-opt">{i.completion ? callLength(i.completion.durationSecs) : "—"}</td>
                  <td className="cv-r cv-col-opt">{i.completion ? i.completion.userTurns : "—"}</td>
                  <td className="cv-r muted">{when}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div className="cv-split cv-split--even" aria-busy="true">
      <span className="cv-sr">Loading the interviews…</span>
      <div className="cv-card cv-pad">
        <Skel size="md" width={120} />
        <Skel size="num" width={200} />
        <Skel size="lg" />
      </div>
      <div className="cv-card cv-pad">
        <Skel size="md" width={120} />
        <Skel size="lg" />
      </div>
    </div>
  );
}
