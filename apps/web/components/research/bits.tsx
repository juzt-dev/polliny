"use client";

import type { ReactNode } from "react";
import { TxLink } from "@/components/Addr";
import type { RewardView } from "@/lib/research/contract";
import { usdc } from "@/lib/format";

/** A labeled figure in a stat strip. */
export function Figure({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="rs-figure">
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note ? <p className="rs-figure-note">{note}</p> : null}
    </div>
  );
}

/** Network provenance chip: behavioral data vs. rewards. */
export function SourceChip({ kind, network }: { kind: "data" | "rewards"; network: string }) {
  return (
    <span className={`rs-chip ${kind === "data" ? "rs-chip-data" : "rs-chip-rewards"}`}>
      {kind === "data" ? `Read-only data · ${network}` : `Test USDC rewards · ${network}`}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`rs-pill rs-pill-${status}`}>{status.replace("_", " ")}</span>;
}

/** Reward state with its devnet transactions. */
export function RewardLine({ reward }: { reward: RewardView }) {
  return (
    <div className="rs-reward-line">
      <StatusPill status={reward.status} />
      <strong>{usdc(reward.amountUnits)} USDC</strong>
      <span className="small muted">(devnet test token)</span>
      {reward.lockTx ? (
        <TxLink signature={reward.lockTx}>Allocation tx ↗</TxLink>
      ) : null}
      {reward.releaseTx ? <TxLink signature={reward.releaseTx}>Payout tx ↗</TxLink> : null}
      {reward.error ? <span className="rs-error-text">{reward.error}</span> : null}
    </div>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="notice notice-error" role="alert">
      {text}
    </p>
  );
}
