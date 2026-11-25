"use client";

import type { ReactNode } from "react";
import { Addr, TxLink } from "@/components/Addr";
import { useNow } from "@/lib/client/useNow";
import { clock, usdc } from "@/lib/format";
import type { CommissionView } from "@/lib/views";

const STATUS_NOTE: Record<CommissionView["status"], string> = {
  Locked: "Held in the vault",
  Released: "Paid to the agent",
  Cancelled: "Refunded, back to the shop",
  Unfunded: "Shop balance was too low",
};

/** Seconds until a commission can be released (0 when it already can), or null if unknown. */
export function secondsLeft(c: CommissionView, now: number | null): number | null {
  if (now === null || !c.unlockAt) return null;
  return Math.max(0, Math.ceil((new Date(c.unlockAt).getTime() - now) / 1000));
}

function When({ c, holdSeconds, now }: { c: CommissionView; holdSeconds: number; now: number | null }) {
  if (c.status !== "Locked") return <span className="muted">{STATUS_NOTE[c.status]}</span>;
  const left = secondsLeft(c, now);
  if (left === null) return <span className="muted">Held in the vault</span>;
  if (left === 0) return <span className="ready">Hold over, ready to release</span>;
  const done = holdSeconds > 0 ? Math.min(1, Math.max(0, 1 - left / holdSeconds)) : 1;
  return (
    <>
      <span>
        Releasable in <strong>{clock(left)}</strong>
      </span>
      <div
        className="hold-bar"
        role="progressbar"
        aria-label="Hold window elapsed"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(done * 100)}
      >
        <span style={{ width: `${done * 100}%` }} />
      </div>
    </>
  );
}

/**
 * Commissions with live hold countdowns and Explorer links. `action` renders
 * an extra control for a row (the dashboard's Release button).
 */
export function CommissionList({
  commissions,
  holdSeconds,
  action,
  emptyText,
}: {
  commissions: CommissionView[];
  holdSeconds: number;
  action?: (c: CommissionView, secondsLeft: number | null) => ReactNode;
  emptyText: string;
}) {
  const now = useNow();
  if (commissions.length === 0) {
    return (
      <div className="rows">
        <p className="empty">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="rows">
      <div className="rows-head" aria-hidden>
        <span>Status</span>
        <span>Commission</span>
        <span>Agent</span>
        <span>Hold window</span>
        <span style={{ textAlign: "right" }}>On Explorer</span>
      </div>
      <ul style={{ listStyle: "none" }}>
        {commissions.map((c) => (
          <li className="row" key={c.orderRef}>
            <span className="row-status">
              <span className={`badge badge-${c.status}`}>{c.status}</span>
            </span>
            <span className="row-amount">
              {usdc(c.amountUnits)}
              <small>USDC on a {usdc(c.subtotalUnits)} order</small>
            </span>
            <span className="row-agent small">
              <Addr address={c.agentWallet} label="Agent" />
            </span>
            <span className="row-when">
              <When c={c} holdSeconds={holdSeconds} now={now} />
            </span>
            <span className="row-txs">
              {c.lockTx && <TxLink signature={c.lockTx}>Lock</TxLink>}
              {c.cancelTx && <TxLink signature={c.cancelTx}>Cancel</TxLink>}
              {c.releaseTx && <TxLink signature={c.releaseTx}>Release</TxLink>}
              {action?.(c, secondsLeft(c, now))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
