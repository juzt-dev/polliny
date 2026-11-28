"use client";

import { Addr, TxLink } from "@/components/Addr";
import { explorerAddress, usdc } from "@/lib/format";
import type { PublicRewardRow, RewardStatus } from "@/lib/research/contract";
import type { RewardState } from "@/lib/escrow";
import { statusTone } from "@/lib/statusTone";
import { useLive } from "./DemoLive";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "./Illustrations";

/** Reward status → the on-chain state it corresponds to (drives dot colour and tone). */
const CHAIN_STATE: Record<RewardStatus, RewardState> = {
  allocating: "allocated",
  allocated: "allocated",
  paid: "paid",
  failed: "unavailable",
};

/** Shown in place of live numbers while the first read runs, after it failed, or with no study. */
function LiveMessage() {
  const { status, ledger } = useLive();
  let text = "Reading the research ledger from devnet…";
  if (status === "error") {
    text = "The research ledger is unreachable right now. Retrying every 5 seconds.";
  } else if (ledger && !ledger.study) {
    text = "No published study yet. Its rewards appear here once a sponsor publishes one.";
  }
  return <p className="pl-ticker__msg t-small muted">{text}</p>;
}

/**
 * The sponsor card's vault well in section 01: an example study at a realistic size, labelled as an
 * example. Live devnet figures stay in the ticker (LiveTicker), never mixed with these.
 */
const EXAMPLE_VAULT = { reward: 20, places: 15, allocated: 1 } as const;

export function ExampleVault() {
  const { reward, places, allocated } = EXAMPLE_VAULT;
  const total = reward * places;
  const locked = reward * allocated;
  const free = total - locked;
  const freeGrow = Math.round((free * 1000) / total);
  const rows = [
    { key: "free", label: "Reserved for new rewards", value: `${free.toFixed(2)} USDC`, tone: "" },
    { key: "locked", label: "Allocated, not yet paid", value: `${locked.toFixed(2)} USDC`, tone: "pollen-text" },
    { key: "rate", label: "Reward per interview", value: `${reward.toFixed(2)} USDC`, tone: "" },
    { key: "places", label: "Places left", value: `${places - allocated} of ${places}`, tone: "" },
  ];
  return (
    <div className="pl-well">
      <div className="pl-well__top">
        <span className="t-small muted">Example study vault</span>
        <span className="t-body num">{total.toFixed(2)} USDC</span>
      </div>
      <div
        className="pl-meter"
        role="img"
        aria-label={`${free.toFixed(2)} USDC reserved, ${locked.toFixed(2)} USDC allocated`}
      >
        <span style={{ flexGrow: freeGrow }} />
        <span style={{ flexGrow: 1000 - freeGrow, minWidth: 8 }} />
      </div>
      <ul className="pl-rows">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="t-small muted">
              {(r.key === "free" || r.key === "locked") && <i className={`pl-dot pl-dot--${r.key}`} aria-hidden />}
              {r.label}
            </span>
            <span className={`t-small num ${r.tone}`}>{r.value}</span>
          </li>
        ))}
      </ul>
      <p className="pl-well__note t-caption muted">Example figures. Live devnet rewards are in the ticker below.</p>
    </div>
  );
}

function latestLabel(r: PublicRewardRow): string {
  if (r.status === "paid") return `Paid to ${r.walletShort}`;
  if (r.status === "failed") return `Not paid to ${r.walletShort}`;
  return `Allocated to ${r.walletShort}`;
}

/**
 * The live devnet strip: totals across every study and the latest reward with its transactions.
 * Real figures only; while the ledger is unread or unreachable it says so instead.
 */
export function LiveTicker() {
  const { ledger, stale } = useLive();
  const study = ledger?.study ?? null;
  const latest = study?.rows[0] ?? null;
  const stats = ledger
    ? [
        { label: "Live studies", value: String(ledger.totals.liveStudies) },
        { label: "Rewards paid", value: String(ledger.totals.paidCount) },
        { label: "Paid out, USDC", value: usdc(ledger.totals.paidUnits) },
      ]
    : [];

  return (
    <section id="ledger" className="pl-wrap" aria-labelledby="ledger-title">
      <div className="pl-ticker__bar">
        <div className="pl-ticker__head">
          <span className="pl-livedot" aria-hidden />
          <h2 id="ledger-title" className="t-small-strong">
            Live on Solana devnet
          </h2>
          <span className="t-caption muted" aria-live="polite">
            {ledger
              ? stale
                ? "Reconnecting…"
                : `Read ${ledger.serverNow.slice(11, 19)} UTC`
              : "Test USDC only"}
          </span>
        </div>
        {ledger ? (
          <dl className="pl-ticker__stats">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="t-caption muted">{s.label}</dt>
                <dd key={s.value} className="t-body num pl-tick">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <LiveMessage />
        )}
        {latest && (
          <p className={`pl-ticker__latest t-small pl-row-in pl-row-in--${CHAIN_STATE[latest.status]}`} key={`${latest.createdAt}-${latest.status}`}>
            <span className="muted">Latest</span>
            <span className={`num ${statusTone(CHAIN_STATE[latest.status])}`}>{usdc(latest.amountUnits)} USDC</span>
            <span className="muted">{latestLabel(latest)}</span>
            {latest.releaseTx ? (
              <TxLink signature={latest.releaseTx}>
                Release <ArrowUpRight />
              </TxLink>
            ) : latest.lockTx ? (
              <TxLink signature={latest.lockTx}>
                Lock <ArrowUpRight />
              </TxLink>
            ) : null}
          </p>
        )}
        <Link href="/ledger" className="pl-ticker__more t-small">
          Full ledger <ArrowRight />
        </Link>
      </div>
    </section>
  );
}

/** Footer addresses, linked to Solana Explorer. */
export function ChainAddresses() {
  const { ledger } = useLive();
  if (!ledger) return null;
  const accounts: [string, string][] = [["Program", ledger.programId]];
  if (ledger.study) {
    accounts.push(
      ["Sponsor vault", ledger.study.vaultAccount],
      ["Vault USDC", ledger.study.vaultTokens],
      ["Study budget", ledger.study.studyAccount],
    );
  }
  return (
    <section className="pl-foot__onchain" aria-labelledby="foot-onchain">
      <h3 id="foot-onchain" className="t-caption muted">
        On chain, open to anyone
      </h3>
      <dl>
        {accounts.map(([label, address]) => (
          <div key={label}>
            <dt className="t-caption muted">{label}</dt>
            <dd className="t-small">
              <Addr address={address} />
              <ArrowUpRight />
            </dd>
          </div>
        ))}
      </dl>
    </section>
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
