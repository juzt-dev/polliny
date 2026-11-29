"use client";

import { useState } from "react";
import { IconCopy, IconExternal } from "@/components/console/icons";
import { Meter, Pill, type PillTone } from "@/components/console/parts";
import { Rows } from "@/components/console/wizard";
import { useHydrated } from "@/lib/client/research";
import { pct, usdc2 } from "@/lib/format";
import type { Campaign, Insights, InterviewRecord } from "@/lib/research/contract";
import { callLength, type InterviewStatus, type StudyProgress } from "@/lib/research/interviews";
import { isAnyWallet } from "@/lib/research/market";
import { programName } from "@/lib/research/wizard";

/** "4:55 PM" for today, "Nov 26" before, in the viewer's time zone. */
export function clock(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  if (d.toDateString() === new Date(now).toDateString()) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Nov 28, 2:07 PM". */
export function stamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "0:52" from seconds into the call. */
export function callTime(secs: number | null): string {
  if (secs === null) return "";
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const STATUS: Record<InterviewStatus, { label: string; tone: PillTone }> = {
  running: { label: "Running", tone: "wait" },
  unclaimed: { label: "Not claimed", tone: "neutral" },
  sending: { label: "Payout sending", tone: "wait" },
  paid: { label: "Paid", tone: "ok" },
  payout_failed: { label: "Payout failed", tone: "bad" },
  not_paid: { label: "Not paid", tone: "off" },
  ended: { label: "No result", tone: "off" },
};

export function InterviewPill({ status }: { status: InterviewStatus }) {
  return <Pill tone={STATUS[status].tone}>{STATUS[status].label}</Pill>;
}

/** "6 min 14 s · 7 answers", or null before the call ended. */
export function callFacts(i: InterviewRecord): string | null {
  const c = i.completion;
  if (!c) return null;
  return `${callLength(c.durationSecs)} · ${c.userTurns} ${c.userTurns === 1 ? "answer" : "answers"}`;
}

export function inviteUrl(origin: string, id: string): string {
  return `${origin}/s/${id}`;
}

function useInviteUrl(id: string): string {
  const hydrated = useHydrated();
  return inviteUrl(hydrated ? window.location.origin : "", id);
}

/** Copies the invite link and says so for a moment. */
export function CopyInvite({
  id,
  variant = "primary",
  label = "Copy invite link",
}: {
  id: string;
  variant?: "primary" | "secondary";
  label?: string;
}) {
  const url = useInviteUrl(id);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  return (
    <>
      <button
        type="button"
        className={`pl-btn pl-btn--${variant} pl-btn--sm`}
        onClick={() => {
          navigator.clipboard
            .writeText(url)
            .then(() => setCopied("yes"))
            .catch(() => setCopied("no"))
            .finally(() => setTimeout(() => setCopied(null), 2000));
        }}
      >
        <IconCopy />
        {copied === "yes" ? "Copied" : label}
      </button>
      <span className="cv-sr" role="status">
        {copied === "yes" ? "Invite link copied" : copied === "no" ? "Could not copy. Select the link and copy it." : ""}
      </span>
    </>
  );
}

export function InviteUrl({ id }: { id: string }) {
  const url = useInviteUrl(id);
  return <span className="cv-link__url">{url}</span>;
}

/** Who can join, in one sentence. */
export function whoCanJoin(c: Campaign): string {
  const e = c.eligibility;
  const places = `${c.maxParticipants} ${c.maxParticipants === 1 ? "place" : "places"}.`;
  // The sponsor's own wallet never takes part, whatever the rules say.
  if (isAnyWallet(e)) return `Open to any wallet except yours. ${places}`;
  const name = programName(e.programLabel);
  const days = `${e.minInactiveDays} ${e.minInactiveDays === 1 ? "day" : "days"}`;
  // With no minimum use, a wallet that never used the program qualifies too.
  if (e.minInteractions <= 0) return `Open to wallets that have not used ${name} in the last ${days}. ${places}`;
  const times = e.minInteractions === 1 ? "once" : `at least ${e.minInteractions} times`;
  const quiet = e.minInactiveDays > 0 ? ` and not in the last ${days}` : "";
  return `Open to wallets that used ${name} ${times}${quiet}. ${places}`;
}

export function ShareCard({ campaign }: { campaign: Campaign }) {
  return (
    <section className="cv-card cv-pad" aria-labelledby="share-t">
      <div className="cv-stack cv-stack--4">
        <h2 id="share-t" className="cv-h2">
          Share the invite link
        </h2>
        <p className="cv-p muted">{whoCanJoin(campaign)}</p>
      </div>
      <div className="cv-link">
        <InviteUrl id={campaign.id} />
        <CopyInvite id={campaign.id} label="Copy link" />
      </div>
      {campaign.visibility === "public" ? <p className="cv-p muted">Also listed on the study market.</p> : null}
      <div>
        <a className="cv-a" href={`/s/${campaign.id}`} target="_blank" rel="noreferrer">
          Preview as a participant
          <IconExternal />
        </a>
      </div>
    </section>
  );
}

const sq = (kind: "ink" | "pollen" | "left") => <span className={`cv-sq cv-sq--${kind}`} aria-hidden="true" />;

/** Interviews done and where the budget went, while the study runs. */
export function ProgressCard({ campaign, progress: p }: { campaign: Campaign; progress: StudyProgress }) {
  const money = (u: bigint) => `${usdc2(u)} USDC`;
  const items = [
    { label: <>{sq("ink")}Paid to participants</>, value: money(p.paid) },
    { label: <>{sq("pollen")}Payout sending</>, value: money(p.sending) },
    ...(p.held > 0n ? [{ label: "Held for running interviews and unpaid rewards", value: money(p.held) }] : []),
    { label: <>{sq("left")}Left for new interviews</>, value: money(p.left) },
    { label: "Platform fee so far", value: money(p.fee) },
  ];
  return (
    <section className="cv-card cv-pad" aria-labelledby="pg-t">
      <div className="cv-stack cv-stack--4">
        <h2 id="pg-t" className="cv-p muted">
          Interviews
        </h2>
        <p className="cv-big">
          {p.completed}
          <small>of {p.max} completed</small>
        </p>
        <p className="cv-p muted">
          {p.running} running · {p.open} {p.open === 1 ? "place" : "places"} open
        </p>
      </div>
      <div className="cv-well">
        <div className="cv-row cv-row--between">
          <span className="cv-p muted">Budget</span>
          <span className="cv-p cv-tnum">{money(p.budget)}</span>
        </div>
        <Meter
          done={Number(p.paid)}
          inFlight={Number(p.sending)}
          total={Number(p.budget)}
          label={`${usdc2(p.paid)} paid, ${usdc2(p.sending)} sending, ${usdc2(p.left)} left of ${money(p.budget)}`}
        />
        <Rows items={items} />
      </div>
      <p className="cv-p muted">
        {usdc2(campaign.rewardUnits)} USDC to each participant. The {pct(campaign.feeBps)} fee on the total is taken as
        each reward is paid.
      </p>
    </section>
  );
}

/** What a closed study spent and returned. */
export function returnedUnits(p: StudyProgress): bigint {
  const r = p.budget - p.paid - p.sending - p.fee;
  return r > 0n ? r : 0n;
}

export function FinalCard({ progress: p }: { progress: StudyProgress }) {
  const money = (u: bigint) => `${usdc2(u)} USDC`;
  return (
    <section className="cv-card cv-pad" aria-labelledby="fin-t">
      <div className="cv-stack cv-stack--4">
        <h2 id="fin-t" className="cv-p muted">
          Final numbers
        </h2>
        <p className="cv-big">
          {p.completed}
          <small>of {p.max} interviews completed</small>
        </p>
      </div>
      <div className="cv-well">
        <Rows
          items={[
            {
              label: (
                <>
                  {sq("ink")}Paid to {p.paidCount} {p.paidCount === 1 ? "participant" : "participants"}
                </>
              ),
              value: money(p.paid),
            },
            ...(p.sending > 0n ? [{ label: <>{sq("pollen")}Payout sending</>, value: money(p.sending) }] : []),
            { label: "Platform fee", value: money(p.fee) },
            { label: <>{sq("left")}Returned to your vault</>, value: money(returnedUnits(p)) },
            { label: "Reserved at publish", value: money(p.budget), total: true },
          ]}
        />
      </div>
    </section>
  );
}

/** Saves text as a file in the browser. */
export function saveText(name: string, text: string, type = "text/markdown"): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "study"
  );
}

/** The findings as a Markdown file, quotes attributed by participant label (P-1…). */
export function exportFindings(c: Campaign, f: Insights, labelOf: (sessionId: string) => string | undefined): void {
  const lines = [
    `# ${c.title}`,
    "",
    `Findings from ${f.transcriptCount} completed ${f.transcriptCount === 1 ? "interview" : "interviews"}, ${stamp(f.generatedAt)}.`,
    "",
    "## Summary",
    "",
    f.summary,
    "",
    "## Themes",
  ];
  for (const t of f.themes) {
    lines.push("", `### ${t.title}${t.kind === "hypothesis" ? " (hypothesis)" : ""}`, "", t.description, "");
    lines.push(`${t.participantCount} of ${f.transcriptCount} participants.`, "");
    for (const e of t.evidence) {
      const who = labelOf(e.sessionId);
      lines.push(`> “${e.quote}”${who ? ` (${who})` : ""}${e.verified ? "" : " [not matched to the transcript]"}`, "");
    }
  }
  lines.push("## Recommendations", "", ...f.recommendations.map((r) => `- ${r.text}`), "");
  lines.push("## On-chain facts and limits", "", ...[...f.observedFacts, ...f.limitations].map((t) => `- ${t}`), "");
  saveText(`${slug(c.title)}-findings.md`, lines.join("\n"));
}

/** One interview's transcript as a plain text file. */
export function exportTranscript(c: Campaign, i: InterviewRecord): void {
  const lines = [
    c.title,
    `Participant ${i.label}`,
    i.startedAt ? `Started ${stamp(i.startedAt)}` : "",
    "",
    ...(i.transcript ?? []).map(
      (t) => `[${callTime(t.timeInCallSecs)}] ${t.role === "agent" ? "Interviewer" : "Participant"}: ${t.message}`,
    ),
  ];
  saveText(`${slug(c.title)}-${i.label.toLowerCase()}.txt`, lines.join("\n"), "text/plain");
}
