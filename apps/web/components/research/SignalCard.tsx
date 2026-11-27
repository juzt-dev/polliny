"use client";

import { Figure, SourceChip } from "@/components/research/bits";
import { formatDate } from "@/lib/client/research";
import type { Snapshot } from "@/lib/research/contract";
import { shortAddr } from "@/lib/format";

const pctText = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/** The deterministic behavioral signal with its full provenance. */
export function SignalCard({ snapshot, compact = false }: { snapshot: Snapshot; compact?: boolean }) {
  const m = snapshot.metrics;
  return (
    <section className="rs-card rs-signal" aria-labelledby={`signal-${snapshot.id}`}>
      <div className="rs-card-head">
        <div>
          <p className="rs-eyebrow">Behavioral signal</p>
          <h2 id={`signal-${snapshot.id}`}>
            {m.inactiveWallets} of {m.walletsWithActivity} {m.programLabel} users inactive for{" "}
            {m.inactivityDays}+ days
          </h2>
        </div>
        <SourceChip kind="data" network={m.network} />
      </div>

      <dl className="rs-figures">
        <Figure label="Inactive rate" value={pctText(m.inactiveRate)} />
        <Figure label="Cohort submitted" value={m.cohortSize} />
        <Figure label="With target activity" value={m.walletsWithActivity} />
        <Figure
          label="Median days since last use"
          value={m.medianDaysSinceLast === null ? "—" : m.medianDaysSinceLast}
        />
      </dl>

      <dl className="rs-provenance">
        <div>
          <dt>Definition</dt>
          <dd>{m.definition}</dd>
        </div>
        <div>
          <dt>Programs</dt>
          <dd className="mono rs-wrap">{m.programIds.join(", ")}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>
            {m.network} via <span className="mono">{m.rpcHost}</span>, up to {m.scanLimitPerWallet}{" "}
            most recent transactions per wallet
          </dd>
        </div>
        <div>
          <dt>Computed</dt>
          <dd>{formatDate(m.computedAt)}</dd>
        </div>
        {m.walletsWithErrors > 0 ? (
          <div>
            <dt>Scan errors</dt>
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
                    <td className="mono" title={w.wallet}>
                      {shortAddr(w.wallet)}
                    </td>
                    <td>{w.error ? "—" : w.interactionCount}</td>
                    <td>{w.error ? <span className="rs-error-text">{w.error}</span> : formatDate(w.lastInteractionAt)}</td>
                    <td>{w.daysSinceLast ?? "—"}</td>
                    <td>
                      {w.scannedTxs}
                      {w.historyComplete ? " (full history)" : ""}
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
