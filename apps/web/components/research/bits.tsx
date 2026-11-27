"use client";

import type { ReactNode } from "react";
import { TxLink } from "@/components/Addr";
import { Tag } from "@/components/ui";
import type { RewardView } from "@/lib/research/contract";
import { usdc } from "@/lib/format";

/** One cell of an `rs-stats` band (any number of cells, wraps by width). */
export function Figure({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <dt className="t-caption muted">{label}</dt>
      <dd className="t-num-lg">{value}</dd>
      {note ? <p className="t-caption muted rs-stat__note">{note}</p> : null}
    </div>
  );
}

/** Network provenance: behavioral data is read-only; rewards are devnet test USDC. */
export function SourceChip({ kind, network }: { kind: "data" | "rewards"; network: string }) {
  return kind === "data" ? (
    <Tag tone="neutral">Read-only data · {network}</Tag>
  ) : (
    <Tag>Test USDC rewards · {network}</Tag>
  );
}

/** States that read as done or healthy take the pollen tag; the rest stay neutral. */
const POLLEN_STATES = new Set(["live", "paid", "completed", "allocated"]);

export function StatusPill({ status }: { status: string }) {
  const label = status.replace("_", " ");
  return POLLEN_STATES.has(status) ? <Tag>{label}</Tag> : <Tag tone="neutral">{label}</Tag>;
}

/** Reward state with its devnet transactions. */
export function RewardLine({ reward }: { reward: RewardView }) {
  return (
    <div className="rs-reward t-small">
      <StatusPill status={reward.status} />
      <span className="t-small-strong num">{usdc(reward.amountUnits)} USDC</span>
      <span className="muted">devnet test token</span>
      {reward.lockTx ? <TxLink signature={reward.lockTx}>Allocation tx</TxLink> : null}
      {reward.releaseTx ? <TxLink signature={reward.releaseTx}>Payout tx</TxLink> : null}
      {reward.error ? (
        <p className="pl-notice pl-notice--error" role="alert">
          {reward.error}
        </p>
      ) : null}
    </div>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="pl-notice pl-notice--error" role="alert">
      {text}
    </p>
  );
}
