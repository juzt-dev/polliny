"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconSearch } from "@/components/console/icons";
import { LoadError, Meter, PageHead, Pill, Skel, StudyStatus } from "@/components/console/parts";
import { researchApi } from "@/lib/client/research";
import type { Campaign, CampaignStatus, StudiesList, StudyStats } from "@/lib/research/contract";
import { ago, usdc, usdc2 } from "@/lib/format";
import { budgetLeft } from "@/lib/research/studies";

type Filter = "all" | CampaignStatus;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "draft", label: "Draft" },
  { key: "closed", label: "Closed" },
];

const newStudy = (
  <Link href="/research/new" className="pl-btn pl-btn--secondary pl-btn--sm">
    New study
  </Link>
);

export function StudiesHome() {
  const [data, setData] = useState<StudiesList | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    researchApi<StudiesList>("GET", "/api/research/campaigns")
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Request failed"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const retry = () => {
    setError(null);
    load();
  };

  let body;
  if (error) body = <LoadError what="your studies" error={error} onRetry={retry} />;
  else if (!data) body = <StudiesSkeleton />;
  else if (data.campaigns.length === 0) body = <FirstStudy />;
  else body = <Studies data={data} />;

  return (
    <main className="cv-main">
      <div className="cv-wrap cv-stack">
        <PageHead title="Studies" actions={data && data.campaigns.length > 0 ? newStudy : undefined} />
        {body}
      </div>
    </main>
  );
}

function Studies({ data }: { data: StudiesList }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  // One clock for every "x min ago" in the table, taken when the data arrived.
  const [now] = useState(() => Date.now());
  const { campaigns, stats, vaultFreeUnits, draftHeldUnits } = data;

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: campaigns.length, live: 0, draft: 0, closed: 0 };
    for (const s of campaigns) c[s.status] += 1;
    return c;
  }, [campaigns]);

  const q = query.trim().toLowerCase();
  const shown = campaigns.filter(
    (c) =>
      (filter === "all" || c.status === filter) &&
      (!q || c.title.toLowerCase().includes(q) || c.eligibility.programLabel.toLowerCase().includes(q)),
  );

  const draft = campaigns.find((c) => c.status === "draft");
  const totals = Object.values(stats).reduce(
    (t, s) => ({ completed: t.completed + s.completed, paid: t.paid + BigInt(s.paidUnits) }),
    { completed: 0, paid: 0n },
  );

  return (
    <>
      {draft ? (
        <DraftAttention campaign={draft} vaultFreeUnits={vaultFreeUnits} heldUnits={draftHeldUnits[draft.id]} />
      ) : null}
      <section className="cv-sec" aria-labelledby="cv-all-studies">
        <h2 id="cv-all-studies" className="cv-sr">
          All studies
        </h2>
        <div className="cv-tools">
          <div className="cv-seg" role="group" aria-label="Filter studies">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label} <span className="cv-n">{counts[f.key]}</span>
              </button>
            ))}
          </div>
          <label className="cv-search">
            <IconSearch />
            <span className="cv-sr">Search studies</span>
            <input type="search" placeholder="Search studies" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        {shown.length === 0 ? (
          <p className="cv-emptyline">
            {q ? `No study matches “${query.trim()}”.` : `No ${filter} studies.`}
          </p>
        ) : (
          <table className="cv-table">
            <caption className="cv-sr">Your studies</caption>
            <thead>
              <tr>
                <th>Study</th>
                <th>Status</th>
                <th className="cv-col-opt">Interviews</th>
                <th className="cv-r">Budget left (USDC)</th>
                <th className="cv-r cv-col-opt">Last activity</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <StudyRow
                  key={c.id}
                  campaign={c}
                  stats={stats[c.id]}
                  vaultFreeUnits={vaultFreeUnits}
                  heldUnits={draftHeldUnits[c.id]}
                  now={now}
                />
              ))}
            </tbody>
          </table>
        )}
        <p className="cv-tablenote">
          {totals.completed} {totals.completed === 1 ? "interview" : "interviews"} completed and {usdc2(totals.paid)} USDC
          paid to participants, all time.
        </p>
      </section>
    </>
  );
}

function StudyRow({
  campaign: c,
  stats,
  vaultFreeUnits,
  heldUnits,
  now,
}: {
  campaign: Campaign;
  stats: StudyStats;
  vaultFreeUnits: string | null;
  /** What the draft's study account already holds, when it has one. */
  heldUnits?: string;
  now: number;
}) {
  const budget = budgetLeft(c, stats, vaultFreeUnits, heldUnits);
  let money: string;
  let moneySub: string;
  if (budget.kind === "draft") {
    money = "—";
    moneySub =
      budget.needUnits === null
        ? "not funded"
        : budget.needUnits > 0n
          ? `needs ${usdc2(budget.needUnits, "up")}`
          : BigInt(heldUnits ?? "0") >= BigInt(c.grossBudgetUnits)
            ? "budget reserved"
            : "vault covers it";
  } else if (budget.kind === "live") {
    money = usdc2(budget.leftUnits, "down");
    moneySub = `of ${usdc2(budget.grossUnits)}`;
  } else {
    money = "0.00";
    moneySub = budget.leftUnits > 0n ? `${usdc2(budget.leftUnits, "down")} back in your vault` : "nothing left to return";
  }

  let when: string;
  if (c.status === "draft") when = `Created ${ago(c.createdAt, now)}`;
  else if (stats.lastActivityAt) when = `${c.status === "closed" ? "Last interview" : "Interview"} ${ago(stats.lastActivityAt, now)}`;
  else if (c.publishedAt) when = `Published ${ago(c.publishedAt, now)}`;
  else when = "—";

  const done = Math.min(stats.completed, c.maxParticipants);
  return (
    <tr>
      <td>
        <div className="cv-cell2">
          <Link className="cv-stretch" href={`/research/${c.id}`}>
            {c.title}
          </Link>
          <span className="cv-sub">
            {c.eligibility.programLabel} · {usdc(c.rewardUnits)} USDC per interview
          </span>
        </div>
      </td>
      <td>
        {c.status === "live" ? (
          <div className="cv-tags">
            <StudyStatus status={c.status} />
            <Pill>{c.visibility === "public" ? "Public" : "Invite-only"}</Pill>
          </div>
        ) : (
          <StudyStatus status={c.status} />
        )}
      </td>
      <td className="cv-col-opt">
        <div className="cv-prog">
          <div className="cv-prog__n">
            <span>
              <b>{done}</b> of {c.maxParticipants}
            </span>
            {stats.running > 0 ? <span>{stats.running} running</span> : null}
          </div>
          <Meter
            done={done}
            inFlight={c.status === "live" ? stats.running : 0}
            total={c.maxParticipants}
            label={`${done} of ${c.maxParticipants} interviews${stats.running ? `, ${stats.running} running` : ""}`}
          />
        </div>
      </td>
      <td className="cv-r">
        <div className="cv-cell2">
          <span>{money}</span>
          <span className="cv-sub">{moneySub}</span>
        </div>
      </td>
      <td className="cv-r cv-col-opt muted">{when}</td>
    </tr>
  );
}

/** The newest draft, called out above the table: it does nothing until it is funded and published. */
function DraftAttention({
  campaign: c,
  vaultFreeUnits,
  heldUnits,
}: {
  campaign: Campaign;
  vaultFreeUnits: string | null;
  heldUnits?: string;
}) {
  const gross = BigInt(c.grossBudgetUnits);
  const free = vaultFreeUnits === null ? null : BigInt(vaultFreeUnits);
  // Part or all of the budget may already sit in the study account (reserved before Publish).
  const held = BigInt(heldUnits ?? "0");
  const rest = gross > held ? gross - held : 0n;
  // "still" only when part of the budget is already reserved.
  const reserves = held > 0n ? "still reserves" : "reserves";
  let detail: string;
  // The heading says "ready" only when the budget is known to be covered.
  let state: "ready" | "short" | "unknown" = "ready";
  if (free === null) {
    // The vault could not be read: say what publishing takes, not whether it is enough.
    state = rest === 0n ? "ready" : "unknown";
    detail =
      rest === 0n
        ? `Its ${usdc2(gross)} USDC budget is reserved. Publish it to open it to participants.`
        : `The study ${reserves} ${usdc2(rest)} USDC from your vault when you publish it. Your vault balance could not be read just now.`;
  }
  else if (rest === 0n) detail = `Its ${usdc2(gross)} USDC budget is reserved. Publish it to open it to participants.`;
  else if (free >= rest)
    detail = `Your vault has ${usdc2(free, "down")} USDC available, enough for the ${usdc2(rest)} it ${reserves}.`;
  else {
    state = "short";
    detail = `It needs ${usdc2(rest - free, "up")} USDC more. Your vault has ${usdc2(free, "down")} available and the study ${reserves} ${usdc2(rest)}.`;
  }
  return (
    <section className="cv-attn" aria-labelledby="cv-attn-title">
      <div className="cv-attn__text">
        <h2 id="cv-attn-title" className="cv-h3">
          “{c.title}”{" "}
          {state === "short" ? "needs funds to go live" : state === "unknown" ? "is waiting to be published" : "is ready to publish"}
        </h2>
        <p className="cv-p muted">{detail}</p>
      </div>
      <Link href={`/research/${c.id}`} className="pl-btn pl-btn--primary pl-btn--sm">
        Fund and publish
      </Link>
    </section>
  );
}

function FirstStudy() {
  return (
    <section className="cv-card cv-empty" aria-labelledby="cv-first-title">
      <div className="cv-stack cv-stack--8 cv-measure">
        <h2 id="cv-first-title" className="t-heading">
          Run your first study
        </h2>
        <p className="t-body muted">
          Find who stopped using your program and interview them. Pay only for completed interviews.
        </p>
      </div>
      <div className="cv-row">
        <Link href="/research/new" className="pl-btn pl-btn--primary">
          New study
        </Link>
      </div>
      <ol className="cv-flow" aria-label="How a study runs">
        <li>
          <span className="muted">Step 1</span>Cohort<span className="muted">Paste wallets. About 2 minutes.</span>
        </li>
        <li>
          <span className="muted">Step 2</span>Signal<span className="muted">See who stopped, read-only.</span>
        </li>
        <li>
          <span className="muted">Step 3</span>Draft<span className="muted">Edit the questions and reward.</span>
        </li>
        <li>
          <span className="muted">Step 4</span>Fund and publish<span className="muted">Deposit test USDC, then go live.</span>
        </li>
      </ol>
    </section>
  );
}

function StudiesSkeleton() {
  return (
    <div aria-busy="true">
      <span className="cv-sr">Loading your studies…</span>
      <div className="cv-skelrow cv-skelrow--head">
        <Skel width={80} />
        <Skel width={56} />
        <Skel width={72} />
        <Skel width={96} />
        <Skel width={88} />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="cv-skelrow">
          <Skel size="md" width="70%" />
          <Skel size="md" width={64} />
          <Skel size="md" />
          <Skel size="md" />
          <Skel size="md" />
        </div>
      ))}
    </div>
  );
}
