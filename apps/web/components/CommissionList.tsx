"use client";

import type { ReactNode } from "react";
import { Addr, TxLink } from "@/components/Addr";
import { Tag } from "@/components/ui";
import { useNow } from "@/lib/client/useNow";
import { clock, usdc } from "@/lib/format";
import { statusTone } from "@/lib/statusTone";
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
  if (left === 0) return <span className="pollen-text">Hold over, ready to release</span>;
  const done = holdSeconds > 0 ? Math.min(1, Math.max(0, 1 - left / holdSeconds)) : 1;
  return (
    <>
      <span>
        Releasable in <span className="t-small-strong num">{clock(left)}</span>
      </span>
      <div
        className="pl-holdbar"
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
    return <p className="t-body muted">{emptyText}</p>;
  }
  return (
    <div className="dash-feed">
      <div className="dash-feed__head t-caption muted" aria-hidden>
        <span>Status</span>
        <span>Commission</span>
        <span>Agent</span>
        <span>Hold window</span>
        <span>On Explorer</span>
      </div>
      <ul>
        {commissions.map((c) => (
          <li className="pl-feed" key={c.orderRef}>
            <span>
              <Tag tone={c.status === "Locked" ? "pollen" : "neutral"} className={statusTone(c.status)}>
                {c.status}
              </Tag>
            </span>
            <span className="dash-feed__amt">
              <span className="t-num-lg">{usdc(c.amountUnits)}</span>
              <span className="t-caption muted">USDC on a {usdc(c.subtotalUnits)} order</span>
            </span>
            <span className="t-small dash-feed__agent">
              <Addr address={c.agentWallet} label="Agent" />
            </span>
            <span className="t-small dash-feed__when">
              <When c={c} holdSeconds={holdSeconds} now={now} />
            </span>
            <span className="pl-feed__links dash-feed__links">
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
