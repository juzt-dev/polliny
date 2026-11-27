"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CampaignBuilder, CostSummary } from "@/components/research/CampaignBuilder";
import { FundingPanel, ShareLink } from "@/components/research/FundingPanel";
import { ErrorNote, StatusPill } from "@/components/research/bits";
import { InsightsView, LedgerView } from "@/components/research/ReportParts";
import { SignalCard } from "@/components/research/SignalCard";
import { SponsorGate } from "@/components/research/SponsorGate";
import { formatDate, researchApi } from "@/lib/client/research";
import type { WalletState } from "@/lib/client/wallet";
import type { Campaign, Report } from "@/lib/research/contract";

const POLL_MS = 5_000;

export function CampaignView({ id }: { id: string }) {
  return (
    <div className="wrap rs-page">
      <p className="small">
        <Link href="/research">← All studies</Link>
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
    return error ? <ErrorNote text={error} /> : <p className="muted">Loading study…</p>;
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
      <header className="rs-page-head">
        <p className="rs-eyebrow">
          Study · <StatusPill status={campaign.status} />
          {campaign.publishedAt ? <span className="muted"> · published {formatDate(campaign.publishedAt)}</span> : null}
        </p>
        <h1>{campaign.title}</h1>
        <p className="lede">{campaign.objective}</p>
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
          <section className="rs-card">
            <ShareLink campaignId={campaign.id} />
            <CostSummary campaign={campaign} />
          </section>
          <LedgerView ledger={report.ledger} />
          <section className="rs-card rs-cta">
            <div>
              <p className="rs-eyebrow">Understand</p>
              <h2>Turn transcripts into evidence-backed findings</h2>
              <p className="small muted">
                Claude reads only completed transcripts. Every quote is checked against the stored
                transcript; unmatched quotes are flagged, never silently kept.
              </p>
            </div>
            <ErrorNote text={regenError} />
            <button
              type="button"
              className="btn"
              onClick={regenerate}
              disabled={regenerating || report.ledger.completedSessions === 0}
            >
              {regenerating ? "Analyzing…" : report.insights ? "Regenerate insights" : "Generate insights"}
            </button>
          </section>
          {report.insights ? <InsightsView insights={report.insights} /> : null}
          {report.snapshot ? <SignalCard snapshot={report.snapshot} /> : null}
          <GuideSummary campaign={campaign} />
        </>
      )}
    </>
  );
}

function GuideSummary({ campaign }: { campaign: Campaign }) {
  const g = campaign.interviewGuide;
  return (
    <details className="rs-card rs-details">
      <summary>Published interview guide and rules</summary>
      <p>
        <strong>Opening:</strong> {g.openingQuestion}
      </p>
      <ol className="rs-bullets">
        {g.questions.map((q) => (
          <li key={q}>{q}</li>
        ))}
      </ol>
      <p className="small muted">
        Eligible: {campaign.eligibility.programLabel} on {campaign.eligibility.network}, at least{" "}
        {campaign.eligibility.minInteractions} interaction(s), last one {campaign.eligibility.minInactiveDays}+
        days ago. Complete: call of {campaign.completion.minDurationSecs}s+ with{" "}
        {campaign.completion.minUserTurns}+ answers.
      </p>
    </details>
  );
}
