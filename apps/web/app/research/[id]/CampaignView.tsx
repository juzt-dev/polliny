"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CampaignBuilder, CostSummary } from "@/components/research/CampaignBuilder";
import { FundingPanel, ShareLink } from "@/components/research/FundingPanel";
import { ErrorNote, StatusPill } from "@/components/research/bits";
import { InsightsView, LedgerView } from "@/components/research/ReportParts";
import { SignalCard } from "@/components/research/SignalCard";
import { SponsorGate } from "@/components/research/SponsorGate";
import { Button } from "@/components/ui";
import { formatDate, researchApi } from "@/lib/client/research";
import type { WalletState } from "@/lib/client/wallet";
import type { Campaign, Report, ReviewItem } from "@/lib/research/contract";

const POLL_MS = 5_000;

export function CampaignView({ id }: { id: string }) {
  return (
    <div className="pl-wrap rs-page">
      <p className="t-small">
        <Link href="/research" className="rs-back">
          ← All studies
        </Link>
      </p>
      <SponsorGate>{({ wallet }) => <CampaignBody id={id} wallet={wallet} />}</SponsorGate>
    </div>
  );
}

function CampaignBody({ id, wallet }: { id: string; wallet: WalletState }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReport(await researchApi<Report>("GET", `/api/research/campaigns/${id}/report`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the study");
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    researchApi<Report>("GET", `/api/research/campaigns/${id}/report`)
      .then((r) => {
        if (!cancelled) setReport(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the study");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const live = report?.campaign.status === "live";
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [live, load]);

  if (!report) {
    return error ? <ErrorNote text={error} /> : <p className="t-body muted">Loading study…</p>;
  }

  const { campaign } = report;
  const setCampaign = (c: Campaign) => setReport((r) => (r ? { ...r, campaign: c } : r));

  async function regenerate() {
    setRegenError(null);
    setRegenerating(true);
    try {
      setReport(await researchApi<Report>("POST", `/api/research/campaigns/${id}/report`));
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : "Could not analyze the transcripts");
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <>
      <header className="pl-head">
        <div className="rs-page-title">
          <p className="t-caption muted">
            Study
            {campaign.publishedAt ? ` · published ${formatDate(campaign.publishedAt)}` : ""}
          </p>
          <h1 className="t-title">{campaign.title}</h1>
          <div className="rs-tags">
            <StatusPill status={campaign.status} />
          </div>
        </div>
        <div className="pl-head__r">
          <p className="t-lead pl-lead">{campaign.objective}</p>
        </div>
      </header>
      <ErrorNote text={error} />

      {campaign.status === "draft" ? (
        <>
          {report.snapshot ? <SignalCard snapshot={report.snapshot} compact /> : null}
          <CampaignBuilder key={campaign.id} campaign={campaign} onSaved={setCampaign} />
          <FundingPanel
            campaign={campaign}
            wallet={wallet}
            onPublished={(c) => {
              setCampaign(c);
              void load();
            }}
          />
        </>
      ) : (
        <>
          <section className="pl-card rs-card" aria-label="Share and budget">
            <ShareLink campaignId={campaign.id} />
            <CostSummary campaign={campaign} />
          </section>
          <LedgerView ledger={report.ledger} />
          {report.reviews.length > 0 ? (
            <ReviewQueue campaignId={campaign.id} items={report.reviews} onDecided={() => void load()} />
          ) : null}
          <section className="pl-card rs-card rs-cta" aria-labelledby="rs-understand-title">
            <div className="rs-cta__text">
              <p className="t-caption muted">Understand</p>
              <h2 id="rs-understand-title" className="t-heading">
                Turn transcripts into evidence-backed findings
              </h2>
              <p className="t-small muted">
                Claude reads only completed transcripts, leaving out interviews still waiting for your review.
                Every quote is checked against the stored transcript; unmatched quotes are flagged, never silently
                kept.
              </p>
            </div>
            <ErrorNote text={regenError} />
            <Button onClick={regenerate} disabled={regenerating || report.ledger.completedSessions === 0}>
              {regenerating ? "Analyzing…" : report.insights ? "Regenerate insights" : "Generate insights"}
            </Button>
          </section>
          {report.insights ? <InsightsView insights={report.insights} /> : null}
          {report.snapshot ? <SignalCard snapshot={report.snapshot} /> : null}
          <GuideSummary campaign={campaign} />
        </>
      )}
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
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = items.filter((i) => i.review.status === "flagged").length;

  async function decide(sessionId: string, decision: "approve" | "reject") {
    setError(null);
    setBusy(sessionId);
    try {
      await researchApi("POST", `/api/research/campaigns/${campaignId}/sessions/${sessionId}/review`, { decision });
      onDecided();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the decision");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="pl-card rs-card" aria-labelledby="rs-review-title">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Review</p>
          <h2 id="rs-review-title" className="t-heading">
            {pending > 0 ? `${pending} interview${pending === 1 ? "" : "s"} waiting for your decision` : "Reviewed interviews"}
          </h2>
        </div>
      </div>
      <p className="t-small muted">
        Claude flagged these as off-topic, or could not check them. It judges only whether the answers address the
        study, never whether they are positive. The reward is paid only if you approve; rejecting frees the slot.
      </p>
      <ErrorNote text={error} />
      {items.map((item) => (
        <div key={item.sessionId} className="rs-details">
          <p className="t-small">
            <strong className="t-small-strong">
              {item.review.status === "flagged" ? "Waiting" : item.review.status === "approved" ? "Approved" : "Rejected"}
            </strong>
            <span className="muted">{item.completedAt ? ` · interview ${formatDate(item.completedAt)}` : ""}</span>
          </p>
          <p className="t-small">
            <span className="muted">Check: </span>
            {item.review.reason}
          </p>
          <ol className="rs-list t-small">
            {item.answers.length ? item.answers.map((a, i) => <li key={i}>{a}</li>) : <li className="muted">No answers recorded.</li>}
          </ol>
          {item.review.status === "flagged" ? (
            <div className="pl-btns">
              <Button size="sm" onClick={() => void decide(item.sessionId, "approve")} disabled={busy !== null}>
                Approve and allow payout
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void decide(item.sessionId, "reject")} disabled={busy !== null}>
                Reject
              </Button>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

function GuideSummary({ campaign }: { campaign: Campaign }) {
  const g = campaign.interviewGuide;
  return (
    <details className="pl-card rs-card rs-details">
      <summary>Published interview guide and rules</summary>
      <p className="t-small">
        <span className="muted">Opening: </span>
        {g.openingQuestion}
      </p>
      <ol className="rs-list t-small">
        {g.questions.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ol>
      <p className="t-small muted">
        Eligible: {campaign.eligibility.programLabel} on {campaign.eligibility.network}, at least{" "}
        {campaign.eligibility.minInteractions} interaction(s), last one {campaign.eligibility.minInactiveDays}+ days
        ago. Complete: a call of {campaign.completion.minDurationSecs}s or more with{" "}
        {campaign.completion.minUserTurns}+ answers.
      </p>
    </details>
  );
}
