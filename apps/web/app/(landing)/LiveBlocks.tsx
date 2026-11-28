"use client";

import Link from "next/link";
import { Addr, TxLink } from "@/components/Addr";
import { explorerAddress, usdc } from "@/lib/format";
import type { PublicLedger, PublicRewardRow, RewardStatus } from "@/lib/research/contract";
import type { RewardState } from "@/lib/escrow";
import { statusTone } from "@/lib/statusTone";
import { useLive } from "./DemoLive";
import { ArrowRight, ArrowUpRight, Hex } from "./Illustrations";

type Study = NonNullable<PublicLedger["study"]>;

/** Reward status → the on-chain state it corresponds to (drives dot colour and tone). */
const CHAIN_STATE: Record<RewardStatus, RewardState> = {
  allocating: "allocated",
  allocated: "allocated",
  paid: "paid",
  failed: "unavailable",
};

const STATE_WORD: Record<RewardStatus, string> = {
  allocating: "allocating",
  allocated: "allocated",
  paid: "paid",
  failed: "failed",
};

/** Shown in place of live numbers while the first read runs, after it failed, or with no study. */
function LiveMessage() {
  const { status, ledger } = useLive();
  let text = "Reading the research ledger from devnet…";
  if (status === "error") {
    text = "The research ledger is unreachable right now. Devnet or the database did not answer; retrying every 5 seconds.";
  } else if (ledger && !ledger.study) {
    text = "No published study yet. Sponsors publish one from the research console; its rewards appear here.";
  }
  return <p className="pl-panel__msg t-body">{text}</p>;
}

/** Cumulative paid and allocated USDC across the study's rewards, oldest first. */
function Chart({ rows }: { rows: PublicRewardRow[] }) {
  const ordered = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (ordered.length < 2) {
    return <p className="t-caption muted">The chart fills in after the second reward.</p>;
  }
  const series = ordered.reduce<{ paid: bigint; held: bigint }[]>((acc, r) => {
    const prev = acc[acc.length - 1] ?? { paid: 0n, held: 0n };
    const amount = BigInt(r.amountUnits);
    acc.push({
      paid: prev.paid + (r.status === "paid" ? amount : 0n),
      held: prev.held + (r.status === "allocated" || r.status === "allocating" ? amount : 0n),
    });
    return acc;
  }, []);
  const max = series.reduce((m, p) => (p.paid > m ? p.paid : p.held > m ? p.held : m), 1n);
  const x = (i: number) => ((i / (series.length - 1)) * 300).toFixed(1);
  const y = (v: bigint) => (130 - Number((v * 104n) / max)).toFixed(1);
  const paidPts = series.map((p, i) => `${x(i)},${y(p.paid)}`).join(" ");
  const heldPts = series.map((p, i) => `${x(i)},${y(p.held)}`).join(" ");
  const last = series[series.length - 1];
  return (
    <svg
      className="pl-chart"
      viewBox="0 0 300 140"
      role="img"
      aria-label={`Paid ${usdc(last.paid)} USDC and allocated ${usdc(last.held)} USDC across ${series.length} rewards`}
    >
      <defs>
        <linearGradient id="pl-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5f5f5" stopOpacity="0.16" />
          <stop offset="1" stopColor="#f5f5f5" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line className="grid" x1="0" y1="26" x2="300" y2="26" />
      <line className="grid" x1="0" y1="78" x2="300" y2="78" />
      <line className="grid" x1="0" y1="130" x2="300" y2="130" />
      <polygon className="area" points={`${paidPts} 300,140 0,140`} />
      <polyline className="released" points={paidPts} />
      <polyline className="locked" points={heldPts} />
    </svg>
  );
}

/** The hero product shot: the featured study's rewards, read live. */
export function HeroPanel() {
  const { ledger } = useLive();
  const study = ledger?.study ?? null;
  return (
    <div className="pl-panel">
      <div className="pl-panel__bar">
        <span className="pl-panel__brand">
          <Hex size={12} />
          {study ? study.title : "Research rewards"}
        </span>
        <span className="t-caption muted">Solana devnet</span>
      </div>
      {study ? <HeroBody study={study} /> : <LiveMessage />}
    </div>
  );
}

function HeroBody({ study }: { study: Study }) {
  return (
    <div className="pl-panel__cols">
      <div className="pl-panel__col">
        <div className="pl-split">
          <div className="pl-stat">
            <span className="pl-stat__label">Rewards paid</span>
            <span key={study.paidCount} className="t-num-lg pl-tick">
              {study.paidCount}
            </span>
          </div>
          <div className="pl-stat">
            <span className="pl-stat__label">Paid out, USDC</span>
            <span key={study.paidUnits} className="t-num-lg pl-tick">
              {usdc(study.paidUnits)}
            </span>
          </div>
        </div>
        <ul className="pl-minirows num">
          {study.rows.slice(0, 4).map((r) => (
            <li
              className={`pl-minirow pl-row-in pl-row-in--${CHAIN_STATE[r.status]}`}
              key={`${r.createdAt}-${r.walletShort}-${r.status}`}
            >
              <span className="t-code-small">{r.walletShort}</span>
              <span>{STATE_WORD[r.status]}</span>
              <span className={statusTone(CHAIN_STATE[r.status])}>{usdc(r.amountUnits)}</span>
            </li>
          ))}
          {study.rows.length === 0 && <li className="t-small muted">No rewards yet.</li>}
        </ul>
        <div className="pl-next">
          <span>Places left</span>
          <span className="num pollen-text">
            {study.slotsLeft} of {study.maxParticipants}
          </span>
        </div>
      </div>
      <div className="pl-panel__col">
        <div className="pl-pair">
          <div className="pl-stat">
            <span className="pl-stat__label">Allocated now, USDC</span>
            <span key={study.vaultLockedUnits} className="t-num-lg pollen-text pl-tick">
              {study.vaultLockedUnits !== null ? usdc(study.vaultLockedUnits) : "—"}
            </span>
          </div>
          <div className="pl-stat">
            <span className="pl-stat__label">Reserved for the study, USDC</span>
            <span key={study.studyReservedUnits} className="t-num-lg pl-tick">
              {study.studyReservedUnits !== null ? usdc(study.studyReservedUnits) : "—"}
            </span>
          </div>
        </div>
        <Chart rows={study.rows} />
        <div className="pl-legend">
          <span>
            <i aria-hidden />
            Paid
          </span>
          <span>
            <i className="dashed" aria-hidden />
            Allocated
          </span>
        </div>
      </div>
    </div>
  );
}

/** The sponsor card's vault well in section 01. */
export function VaultWell() {
  const { ledger } = useLive();
  const study = ledger?.study ?? null;
  const read = study !== null && study.studyReservedUnits !== null && study.vaultLockedUnits !== null;
  const free = read ? BigInt(study.studyReservedUnits!) : 0n;
  const locked = read ? BigInt(study.vaultLockedUnits!) : 0n;
  const total = free + locked;
  const freeGrow = total > 0n ? Number((free * 1000n) / total) : 0;
  const rows = [
    { key: "free", label: "Reserved for new rewards", value: read ? usdc(free) : "—", tone: "" },
    { key: "locked", label: "Allocated, not yet paid", value: read ? usdc(locked) : "—", tone: "pollen-text" },
    { key: "rate", label: "Reward per interview", value: study ? `${usdc(study.rewardUnits)} USDC` : "—", tone: "" },
  ];
  return (
    <div className="pl-well">
      <div className="pl-well__top">
        <span className="t-small muted">{study ? "Featured study vault" : "Sponsor vault"}</span>
        <span className="t-body num">
          {read ? `${usdc(total)} USDC` : study ? "Reading devnet…" : "No study yet"}
        </span>
      </div>
      <div
        className="pl-meter"
        role="img"
        aria-label={read ? `${usdc(free)} USDC reserved, ${usdc(locked)} USDC allocated` : "Vault not read yet"}
      >
        <span style={{ flexGrow: freeGrow }} />
        <span style={{ flexGrow: total > 0n ? 1000 - freeGrow : 0, minWidth: locked > 0n ? 8 : 0 }} />
      </div>
      <ul className="pl-rows">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="t-small muted">
              {r.key !== "rate" && <i className={`pl-dot pl-dot--${r.key}`} aria-hidden />}
              {r.label}
            </span>
            <span key={r.value} className={`t-small num pl-tick ${r.tone}`}>
              {r.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function feedDetail(r: PublicRewardRow): string {
  if (r.status === "paid") return `Sent to ${r.walletShort}`;
  if (r.status === "failed") return "Not paid; the vault or chain refused it";
  if (r.status === "allocated") return "Allocated, release pending";
  return "Allocating on chain";
}

/** Section 02 body: live counters and reward feed, then totals and the study itself. */
export function Ledger() {
  const { ledger, stale } = useLive();
  const study = ledger?.study ?? null;
  const counters = [
    {
      label: "Reserved for the study, USDC",
      value: study?.studyReservedUnits != null ? usdc(study.studyReservedUnits) : "—",
      tone: "",
    },
    {
      label: "Allocated now, USDC",
      value: study?.vaultLockedUnits != null ? usdc(study.vaultLockedUnits) : "—",
      tone: "pollen-text",
    },
    { label: "Paid to participants, USDC", value: study ? usdc(study.paidUnits) : "—", tone: "" },
    { label: "Places left", value: study ? `${study.slotsLeft} of ${study.maxParticipants}` : "—", tone: "" },
  ];

  return (
    <>
      <div className="pl-body pl-shot pl-shot--ledger">
        <div className="pl-panel">
          <div className="pl-counters">
            {counters.map((c) => (
              <div key={c.label}>
                <span className="t-caption muted">{c.label}</span>
                <span key={c.value} className={`t-heading num pl-tick ${c.tone}`}>
                  {c.value}
                </span>
              </div>
            ))}
          </div>
          {!study ? (
            <LiveMessage />
          ) : study.rows.length === 0 ? (
            <p className="pl-feed__empty t-body">No rewards from this study yet.</p>
          ) : (
            <ul>
              {study.rows.map((r) => (
                <li
                  className={`pl-feed pl-row-in pl-row-in--${CHAIN_STATE[r.status]}`}
                  key={`${r.createdAt}-${r.walletShort}-${r.status}`}
                >
                  <span className="pl-feed__kind">
                    <i className={CHAIN_STATE[r.status]} aria-hidden />
                    {r.status === "paid" ? "Paid" : r.status === "failed" ? "Failed" : "Allocated"}
                  </span>
                  <span>
                    Reward <span className="t-code-small">{r.walletShort}</span>
                  </span>
                  <span className={`pl-feed__amt ${statusTone(CHAIN_STATE[r.status])}`}>
                    {usdc(r.amountUnits)} USDC
                  </span>
                  <span className="pl-feed__detail muted">{feedDetail(r)}</span>
                  <span className="pl-feed__links">
                    {r.lockTx && <TxLink signature={r.lockTx}>Lock</TxLink>}
                    {r.releaseTx && <TxLink signature={r.releaseTx}>Release</TxLink>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="pl-panel__foot" aria-live="polite">
            {study && `Reward ${usdc(study.rewardUnits)} USDC per completed interview · `}
            {ledger
              ? stale
                ? "Lost contact with devnet for a moment. Retrying every 5 seconds."
                : `Read every 5 seconds. Last read ${ledger.serverNow.slice(11, 19)} UTC.`
              : "Live devnet data appears here."}
          </p>
        </div>
      </div>

      <div className="pl-subsec">
        <div className="pl-subsec__head">
          <h3 className="t-subheading">Across all studies</h3>
          <p className="t-body muted">Counted from the research ledger; every payout is a devnet transaction.</p>
        </div>
        {ledger ? (
          <dl className="pl-stats">
            <div>
              <dt className="t-caption muted">Live studies</dt>
              <dd key={ledger.totals.liveStudies} className="t-num-lg pl-tick">
                {ledger.totals.liveStudies}
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Rewards paid</dt>
              <dd key={ledger.totals.paidCount} className="t-num-lg pl-tick">
                {ledger.totals.paidCount}
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Paid out, USDC</dt>
              <dd key={ledger.totals.paidUnits} className="t-num-lg pl-tick">
                {usdc(ledger.totals.paidUnits)}
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Interviews completed, featured study</dt>
              <dd className="t-num-lg">{study ? study.completedInterviews : "—"}</dd>
            </div>
            <div>
              <dt className="t-caption muted">Reward per interview, USDC</dt>
              <dd className="t-num-lg">{study ? usdc(study.rewardUnits) : "—"}</dd>
            </div>
          </dl>
        ) : (
          <p className="t-body muted">Waiting for the ledger.</p>
        )}
      </div>

      <div className="pl-subsec">
        <div className="pl-subsec__head">
          <h3 className="t-subheading">The featured study</h3>
          <p className="t-body muted">What the sponsor wants to learn, as published to participants.</p>
        </div>
        {study ? (
          <div>
            <p className="t-body">{study.objective}</p>
            {study.status === "live" && study.slotsLeft > 0 && (
              <Link href={`/s/${study.id}`} className="t-body pl-tlink">
                Take part <ArrowRight />
              </Link>
            )}
          </div>
        ) : (
          <p className="t-body muted">{ledger ? "No published study yet." : "Waiting for the ledger."}</p>
        )}
      </div>
    </>
  );
}

/** Footer addresses, linked to Solana Explorer. */
export function ChainAddresses() {
  const { ledger } = useLive();
  if (!ledger) return null;
  return (
    <div className="pl-foot__chain t-caption muted">
      <span>
        Program <Addr address={ledger.programId} />
      </span>
      {ledger.study && (
        <>
          <span>
            Sponsor vault <Addr address={ledger.study.vaultAccount} />
          </span>
          <span>
            Vault USDC <Addr address={ledger.study.vaultTokens} />
          </span>
          <span>
            Study budget <Addr address={ledger.study.studyAccount} />
          </span>
        </>
      )}
    </div>
  );
}

/** "Program on Explorer" in the footer's developer column, as a list item. */
export function ProgramLink() {
  const { ledger } = useLive();
  if (!ledger) return null;
  return (
    <li>
      <a className="pl-foot__link t-small" href={explorerAddress(ledger.programId)} target="_blank" rel="noreferrer">
        Program on Explorer
        <ArrowUpRight />
      </a>
    </li>
  );
}
