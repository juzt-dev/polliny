"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { IconDownload } from "@/components/console/icons";
import { LoadError, PageHead, Pill, Skel } from "@/components/console/parts";
import { CopyInvite, exportFindings } from "@/components/console/study";
import { researchApi } from "@/lib/client/research";
import { ago } from "@/lib/format";
import type { Campaign, InterviewsList, Report } from "@/lib/research/contract";
import { studyProgress, type StudyProgress } from "@/lib/research/interviews";
import { CloseStudyDialog } from "./CloseStudy";
import { DraftReview } from "./DraftReview";

const POLL_MS = 10_000;

export type StudyData = {
  report: Report;
  /** Null until the first load of the interviews. */
  list: InterviewsList | null;
  listError: string | null;
  progress: StudyProgress | null;
  /** A live study whose places are all taken by completed or running interviews. */
  full: boolean;
  /** When the study was last loaded; relative times count from here. */
  now: number;
  reload: () => void;
  setReport: (r: Report) => void;
  /** The close transaction signed in this visit; null when the study was already closed on chain. */
  closedTx: string | null | undefined;
};

const StudyContext = createContext<StudyData | null>(null);

export function useStudy(): StudyData {
  const data = useContext(StudyContext);
  if (!data) throw new Error("useStudy outside StudyFrame");
  return data;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : "Request failed";
}

/**
 * Every study page: loads the study once for all tabs and keeps it fresh while it is live.
 * A draft shows step 3 of the wizard instead; the fund page loads on its own.
 */
export function StudyFrame({ id, children }: { id: string; children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  if (segment === "fund") return children;
  return <Study id={id}>{children}</Study>;
}

function Study({ id, children }: { id: string; children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<InterviewsList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [closing, setClosing] = useState(false);
  const [closedTx, setClosedTx] = useState<string | null | undefined>(undefined);
  // `?close=1` (from Funds) opens the close dialog.
  const askClose = useSearchParams().get("close") === "1";
  const router = useRouter();
  const pathname = usePathname();

  const load = useCallback(() => {
    researchApi<Report>("GET", `/api/research/campaigns/${id}/report`)
      .then((r) => {
        setNow(Date.now());
        setReport(r);
        setError(null);
        if (r.campaign.status === "draft") return;
        return researchApi<InterviewsList>("GET", `/api/research/campaigns/${id}/interviews`).then(
          (l) => {
            setList(l);
            setListError(null);
          },
          (err: unknown) => setListError(message(err)),
        );
      })
      .catch((err: unknown) => setError(message(err)));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const live = report?.campaign.status === "live";
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [live, load]);

  const setCampaign = useCallback((c: Campaign) => setReport((r) => (r ? { ...r, campaign: c } : r)), []);

  const data = useMemo((): StudyData | null => {
    if (!report) return null;
    const progress = list ? studyProgress(report.campaign, list.interviews) : null;
    return {
      report,
      list,
      listError,
      progress,
      full: report.campaign.status === "live" && progress !== null && progress.open === 0,
      now,
      reload: load,
      setReport,
      closedTx,
    };
  }, [report, list, listError, now, load, closedTx]);

  const endClose = () => {
    setClosing(false);
    if (askClose) router.replace(pathname, { scroll: false });
  };

  if (!data) {
    return (
      <main className="cv-main">
        <div className="cv-wrap cv-stack">
          {error ? (
            <LoadError
              what="this study"
              error={error}
              onRetry={() => {
                setError(null);
                load();
              }}
            />
          ) : (
            <div className="cv-stack cv-stack--16" aria-busy="true">
              <span className="cv-sr">Loading the study…</span>
              <Skel size="md" width={160} />
              <Skel size="num" width={360} />
              <Skel size="lg" />
              <Skel size="lg" />
            </div>
          )}
        </div>
      </main>
    );
  }

  if (data.report.campaign.status === "draft") {
    return <DraftReview key={data.report.campaign.id} campaign={data.report.campaign} onChange={setCampaign} />;
  }

  return (
    <StudyContext value={data}>
      <main className="cv-main">
        <div className="cv-wrap cv-stack">
          <StudyHead data={data} tab={segment ?? "overview"} onClose={() => setClosing(true)} />
          {error ? (
            <p className="cv-note cv-note--bad" role="alert">
              Could not refresh the study: {error}. Showing what was loaded before.
            </p>
          ) : null}
          {children}
        </div>
      </main>
      {(closing || askClose) && data.report.campaign.status === "live" && data.list ? (
        <CloseStudyDialog
          campaign={data.report.campaign}
          interviews={data.list.interviews}
          onClose={endClose}
          onClosed={(closed, signature) => {
            setReport({ ...data.report, campaign: closed });
            setClosedTx(signature);
            endClose();
            load();
          }}
        />
      ) : null}
    </StudyContext>
  );
}

function StudyHead({ data, tab, onClose }: { data: StudyData; tab: string; onClose: () => void }) {
  const { campaign: c, insights } = data.report;
  const count = data.list?.interviews.length;
  const fresh = c.status === "live" && count === 0;
  const status =
    c.status === "closed" ? (
      <Pill tone="off">Closed</Pill>
    ) : data.full ? (
      <Pill>Full</Pill>
    ) : (
      <Pill tone="ok">Live</Pill>
    );
  const exportButton =
    insights && data.list ? (
      <button
        type="button"
        className="pl-btn pl-btn--secondary pl-btn--sm"
        onClick={() => {
          const wallets = new Map(data.list?.interviews.map((i) => [i.id, i.wallet]));
          exportFindings(c, insights, (sid) => wallets.get(sid));
        }}
      >
        <IconDownload />
        Export findings
      </button>
    ) : null;
  // Closing needs the interviews to show what it does to the money.
  const closeButton =
    c.status === "live" && data.list ? (
      <button
        type="button"
        className={data.full ? "pl-btn pl-btn--primary pl-btn--sm" : "cv-quiet"}
        onClick={onClose}
      >
        Close study
      </button>
    ) : null;
  const actions =
    c.status === "closed" ? (
      exportButton
    ) : data.full ? (
      <>
        {exportButton}
        {closeButton}
      </>
    ) : (
      <>
        {closeButton}
        {fresh || !data.list ? null : (
          // Pollen marks the page's main action: the invite link on the Overview, a quiet copy elsewhere.
          <CopyInvite id={c.id} variant={tab === "overview" ? "primary" : "secondary"} />
        )}
      </>
    );

  const tabs = [
    { key: "overview", label: "Overview", href: `/research/${c.id}` },
    { key: "interviews", label: "Interviews", href: `/research/${c.id}/interviews`, n: count },
    { key: "findings", label: "Findings", href: `/research/${c.id}/findings` },
    { key: "setup", label: "Setup", href: `/research/${c.id}/setup` },
  ];

  return (
    <div className="cv-stack cv-stack--24">
      <PageHead
        crumb={<Link href="/research">Studies</Link>}
        title={c.title}
        meta={
          <>
            {status}
            <span>{c.eligibility.programLabel}</span>
            {c.publishedAt ? <span>Published {ago(c.publishedAt, data.now)}</span> : null}
          </>
        }
        actions={actions}
      />
      <nav className="cv-tabs" aria-label="Study sections">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} aria-current={tab === t.key ? "page" : undefined}>
            {t.label}
            {t.n !== undefined ? <span className="cv-n">{t.n}</span> : null}
          </Link>
        ))}
      </nav>
    </div>
  );
}
