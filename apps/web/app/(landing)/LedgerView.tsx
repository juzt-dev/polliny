"use client";

import Link from "next/link";
import { TxLink } from "@/components/Addr";
import { explorerAddress, usdc } from "@/lib/format";
import type { PublicLedger, PublicRewardRow, RewardStatus } from "@/lib/research/contract";
import type { RewardState } from "@/lib/escrow";
import { statusTone } from "@/lib/statusTone";
import { useLive } from "./DemoLive";
import { ArrowRight, ArrowUpRight } from "./Illustrations";

/** Reward status → the on-chain state it corresponds to (drives dot colour and tone). */
const CHAIN_STATE: Record<RewardStatus, RewardState> = {
  allocating: "allocated",
  allocated: "allocated",
  paid: "paid",
  failed: "unavailable",
};

function feedDetail(r: PublicRewardRow): string {
  if (r.status === "paid") return `Sent to ${r.walletShort}`;
  if (r.status === "failed") return "Not paid; the vault or chain refused it";
  if (r.status === "allocated") return "Allocated, release pending";
  return "Allocating on chain";
}

type Study = NonNullable<PublicLedger["study"]>;

/** What each public account is, for someone checking it on Explorer. */
function accounts(ledger: PublicLedger): { label: string; body: string; address: string }[] {
  const list = [
    {
      label: "Escrow program",
      body: "The only code that can move reward USDC. It pays a study’s fixed reward to a verified wallet, once.",
      address: ledger.programId,
    },
  ];
  if (ledger.study) {
    list.push(
      {
        label: "Sponsor vault",
        body: "Holds the sponsor’s deposit and tracks what is allocated but not yet paid.",
        address: ledger.study.vaultAccount,
      },
      {
        label: "Vault USDC",
        body: "The token account holding the USDC. Every payout leaves from here.",
        address: ledger.study.vaultTokens,
      },
      {
        label: "Study budget",
        body: "The budget reserved for this study, so it cannot be spent on another one.",
        address: ledger.study.studyAccount,
      },
    );
  }
  return list;
}

function LiveLine() {
  const { ledger, status, stale } = useLive();
  let text = "Reading devnet…";
  if (status === "error" && !ledger) text = "Devnet or the database did not answer. Retrying every 5 seconds.";
  else if (ledger && stale) text = "Lost contact with devnet for a moment. Retrying every 5 seconds.";
  else if (ledger) text = `Read every 5 seconds · last read ${ledger.serverNow.slice(11, 19)} UTC`;
  return (
    <p className="pl-lg__live t-small muted" aria-live="polite">
      <span className="pl-livedot" aria-hidden />
      {text}
    </p>
  );
}

function StudyBlock({ study }: { study: Study }) {
  const figures = [
    {
      label: "Reserved, not yet allocated",
      value: study.studyReservedUnits != null ? `${usdc(study.studyReservedUnits)} USDC` : "—",
      tone: "",
    },
    {
      label: "Allocated, not yet paid",
      value: study.vaultLockedUnits != null ? `${usdc(study.vaultLockedUnits)} USDC` : "—",
      tone: "pollen-text",
    },
    { label: "Paid to participants", value: `${usdc(study.paidUnits)} USDC`, tone: "" },
    { label: "Places left", value: `${study.slotsLeft} of ${study.maxParticipants}`, tone: "" },
  ];
  const open = study.status === "live" && study.slotsLeft > 0;
  const isPrivate = study.visibility === "invite";
  return (
    <div className="pl-card pl-lg__study">
      <div className="pl-lg__study-head">
        <div>
          <span className="t-small muted">Featured study · {usdc(study.rewardUnits)} USDC per completed interview</span>
          <div className="pl-lg__title">
            <h3 className="t-heading">{study.title}</h3>
            {isPrivate && <span className="pl-tag pl-tag--neutral t-caption">Private</span>}
          </div>
          <p className="t-body muted">{study.objective}</p>
          {isPrivate && <p className="t-small muted">Private study. Join with the link from the project.</p>}
        </div>
        {open && !isPrivate && (
          <Link href={`/s/${study.id}`} className="pl-btn pl-btn--secondary pl-btn--sm pl-lg__join">
            Open the study <ArrowRight />
          </Link>
        )}
      </div>
      <dl className="pl-lg__grid pl-lg__grid--4">
        {figures.map((f) => (
          <div key={f.label}>
            <dt className="t-caption muted">{f.label}</dt>
            <dd key={f.value} className={`t-subheading num pl-tick ${f.tone}`}>
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="pl-lg__feed">
        <h4 className="t-small-strong">Rewards, newest first</h4>
        {study.rows.length === 0 ? (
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
                <span className={`pl-feed__amt ${statusTone(CHAIN_STATE[r.status])}`}>{usdc(r.amountUnits)} USDC</span>
                <span className="pl-feed__detail muted">{feedDetail(r)}</span>
                <span className="pl-feed__links">
                  {r.lockTx && <TxLink signature={r.lockTx}>Lock</TxLink>}
                  {r.releaseTx && <TxLink signature={r.releaseTx}>Release</TxLink>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The /ledger page body: totals, the featured study's vault and payouts, the accounts behind them. */
export function LedgerView() {
  const { ledger } = useLive();
  const totals = ledger
    ? [
        { label: "Live studies", value: String(ledger.totals.liveStudies) },
        { label: "Rewards paid", value: String(ledger.totals.paidCount) },
        { label: "Paid out, USDC", value: usdc(ledger.totals.paidUnits) },
      ]
    : [];

  return (
    <>
      <section className="pl-wrap pl-lg__hero" aria-labelledby="ledger-title">
        <span className="t-small muted">Public ledger · Solana devnet</span>
        <h1 id="ledger-title" className="t-display">
          Every reward, on chain.{" "}
          <br />
          <span className="muted">Check it without an account.</span>
        </h1>
        <p className="t-lead pl-lead">
          Sponsor budgets sit in a program vault and every payout is a devnet transaction. These figures are read
          from the chain and the research ledger; nothing here is an estimate.
        </p>
        <LiveLine />
      </section>

      <section className="pl-wrap" aria-labelledby="ledger-totals">
        <div className="pl-sec">
          <h2 id="ledger-totals" className="t-title">
            Across all studies
          </h2>
          {ledger ? (
            <dl className="pl-lg__grid pl-lg__grid--3">
              {totals.map((t) => (
                <div key={t.label}>
                  <dt className="t-caption muted">{t.label}</dt>
                  <dd key={t.value} className="t-num-lg pl-tick">
                    {t.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="t-body muted pl-lg__gap">Waiting for the ledger.</p>
          )}
        </div>
      </section>

      <section className="pl-wrap" aria-labelledby="ledger-study">
        <div className="pl-sec">
          <h2 id="ledger-study" className="t-title">
            The featured study
          </h2>
          <div className="pl-lg__gap">
            {ledger?.study ? (
              <StudyBlock study={ledger.study} />
            ) : (
              <p className="t-body muted">
                {ledger ? "No published study yet. Its vault and rewards appear here once a sponsor publishes one." : "Waiting for the ledger."}
              </p>
            )}
          </div>
        </div>
      </section>

      {ledger && (
        <section className="pl-wrap" aria-labelledby="ledger-accounts">
          <div className="pl-sec">
            <div className="pl-head">
              <h2 id="ledger-accounts" className="t-title">
                The accounts
              </h2>
              <p className="t-lead pl-lead">
                Open any of them on Solana Explorer. A Release transaction moves USDC from the vault’s token account to
                one participant wallet, for exactly the study’s reward.
              </p>
            </div>
            <ul className="pl-lg__accounts">
              {accounts(ledger).map((a) => (
                <li key={a.label}>
                  <div>
                    <h3 className="t-small-strong">{a.label}</h3>
                    <p className="t-small muted">{a.body}</p>
                  </div>
                  <a
                    className="t-code-small pl-lg__addr"
                    href={explorerAddress(a.address)}
                    target="_blank"
                    rel="noreferrer"
                    title={a.address}
                  >
                    {a.address}
                    <ArrowUpRight />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
