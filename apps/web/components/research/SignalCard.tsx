"use client";

import { Figure, SourceChip } from "@/components/research/bits";
import { formatDate } from "@/lib/client/research";
import type { Snapshot } from "@/lib/research/contract";
import { shortAddr } from "@/lib/format";

const pctText = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/** The deterministic behavioral signal with its full provenance. */
export function SignalCard({ snapshot, compact = false }: { snapshot: Snapshot; compact?: boolean }) {
  const m = snapshot.metrics;
  const titleId = `signal-${snapshot.id}`;
  return (
    <section className="pl-card rs-card" aria-labelledby={titleId}>
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Behavioral signal</p>
          <h2 id={titleId} className="t-heading">
            {m.inactiveWallets} of {m.walletsWithActivity} {m.programLabel} users inactive for{" "}
            {m.inactivityDays}+ days
          </h2>
        </div>
        <SourceChip kind="data" network={m.network} />
      </div>

      <dl className="rs-stats">
        <Figure label="Inactive rate" value={pctText(m.inactiveRate)} />
        <Figure label="Cohort submitted" value={m.cohortSize} />
        <Figure label="With target activity" value={m.walletsWithActivity} />
        <Figure
          label="Median days since last use"
          value={m.medianDaysSinceLast === null ? "—" : m.medianDaysSinceLast}
        />
      </dl>

      <dl className="rs-facts t-small">
        <div>
          <dt className="muted">Definition</dt>
          <dd>{m.definition}</dd>
        </div>
        <div>
          <dt className="muted">Programs</dt>
          <dd className="t-code-small">{m.programIds.join(", ")}</dd>
        </div>
        <div>
          <dt className="muted">Source</dt>
          <dd>
            {m.network} via <span className="mono">{m.rpcHost}</span>, up to {m.scanLimitPerWallet} most
            recent transactions per wallet
          </dd>
        </div>
        <div>
          <dt className="muted">Computed</dt>
          <dd>{formatDate(m.computedAt)}</dd>
        </div>
        {m.walletsWithErrors > 0 ? (
          <div>
            <dt className="muted">Scan errors</dt>
            <dd>{m.walletsWithErrors} wallet(s) could not be read and are excluded</dd>
          </div>
        ) : null}
      </dl>

      {!compact && snapshot.wallets.length > 0 ? (
        <details className="rs-details">
          <summary>Per-wallet evidence ({snapshot.wallets.length})</summary>
          <div className="rs-table-scroll">
            <table className="rs-table">
              <thead>
                <tr>
                  <th scope="col">Wallet</th>
                  <th scope="col">Interactions</th>
                  <th scope="col">Last interaction</th>
                  <th scope="col">Days since</th>
                  <th scope="col">Txs scanned</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.wallets.map((w) => (
                  <tr key={w.wallet}>
                    <td className="t-code-small" title={w.wallet}>
                      {shortAddr(w.wallet)}
                    </td>
                    <td className="num">{w.error ? "—" : w.interactionCount}</td>
                    <td>{w.error ? <span className="muted">{w.error}</span> : formatDate(w.lastInteractionAt)}</td>
                    <td className="num">{w.daysSinceLast ?? "—"}</td>
                    <td className="num">
                      {w.scannedTxs}
                      {w.historyComplete ? <span className="muted"> (full history)</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}
