"use client";

import { TxLink } from "@/components/Addr";
import { Figure, SourceChip, StatusPill } from "@/components/research/bits";
import { formatDate } from "@/lib/client/research";
import type { Insights, Report, Theme } from "@/lib/research/contract";
import { shortAddr, usdc } from "@/lib/format";

export function LedgerView({ ledger }: { ledger: Report["ledger"] }) {
  return (
    <section className="rs-card" aria-labelledby="rs-ledger-title">
      <div className="rs-card-head">
        <div>
          <p className="rs-eyebrow">Rewards ledger</p>
          <h2 id="rs-ledger-title">Funded, reserved and paid</h2>
        </div>
        <SourceChip kind="rewards" network="devnet" />
      </div>
      <dl className="rs-figures">
        <Figure label="Vault free" value={ledger.vaultFreeUnits === null ? "—" : `${usdc(ledger.vaultFreeUnits)} USDC`} />
        <Figure
          label="Vault allocated"
          value={ledger.vaultLockedUnits === null ? "—" : `${usdc(ledger.vaultLockedUnits)} USDC`}
        />
        <Figure label="Slots reserved" value={ledger.reservedSlots} />
        <Figure label="Completed interviews" value={ledger.completedSessions} />
        <Figure label="Paid" value={`${ledger.paidCount} · ${usdc(ledger.paidUnits)} USDC`} />
        <Figure label="Platform fees" value={`${usdc(ledger.feeUnits)} USDC`} />
      </dl>
      {ledger.rows.length === 0 ? (
        <p className="muted">No rewards yet.</p>
      ) : (
        <div className="rs-table-scroll">
          <table className="rs-table">
            <thead>
              <tr>
                <th scope="col">Wallet</th>
                <th scope="col">Status</th>
                <th scope="col">Reward</th>
                <th scope="col">Transactions</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {ledger.rows.map((row) => (
                <tr key={`${row.wallet}-${row.createdAt}`}>
                  <td className="mono" title={row.wallet}>
                    {shortAddr(row.wallet)}
                  </td>
                  <td>
                    <StatusPill status={row.status} />
                    {row.error ? <div className="rs-error-text small">{row.error}</div> : null}
                  </td>
                  <td>{usdc(row.amountUnits)} USDC</td>
                  <td className="rs-tx-cell">
                    {row.lockTx ? <TxLink signature={row.lockTx}>allocate ↗</TxLink> : null}
                    {row.releaseTx ? <TxLink signature={row.releaseTx}>payout ↗</TxLink> : null}
                    {!row.lockTx && !row.releaseTx ? "—" : null}
                  </td>
                  <td>{formatDate(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ThemeCard({ theme }: { theme: Theme }) {
  const unverified = theme.evidence.filter((e) => !e.verified).length;
  return (
    <article className="rs-theme">
      <header>
        <span className={`rs-kind rs-kind-${theme.kind}`}>
          {theme.kind === "self_reported" ? "Self-reported" : "Hypothesis"}
        </span>
        <h4>{theme.title}</h4>
        <span className="small muted">
          {theme.participantCount} participant{theme.participantCount === 1 ? "" : "s"} with verified quotes
        </span>
      </header>
      <p>{theme.description}</p>
      {theme.evidence.length > 0 ? (
        <ul className="rs-quotes">
          {theme.evidence.map((e, i) => (
            <li key={i} className={e.verified ? "rs-quote" : "rs-quote rs-quote-unverified"}>
              <blockquote>“{e.quote}”</blockquote>
              <span className="small">
                {e.verified ? (
                  <span className="rs-verified">✓ Found verbatim in transcript</span>
                ) : (
                  <span className="rs-unverified">⚠ Not found in transcript — do not rely on it</span>
                )}{" "}
                <span className="muted mono">session {e.sessionId.slice(0, 8)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {unverified > 0 ? (
        <p className="small rs-unverified">{unverified} quote(s) could not be matched to a transcript.</p>
      ) : null}
    </article>
  );
}

export function InsightsView({ insights }: { insights: Insights }) {
  const reported = insights.themes.filter((t) => t.kind === "self_reported");
  const hypotheses = insights.themes.filter((t) => t.kind === "hypothesis");
  return (
    <section className="rs-card rs-insights" aria-labelledby="rs-insights-title">
      <div className="rs-card-head">
        <div>
          <p className="rs-eyebrow">Research findings · analyzed by Claude</p>
          <h2 id="rs-insights-title">What participants told us</h2>
        </div>
        <span className="small muted">
          {insights.transcriptCount} transcript{insights.transcriptCount === 1 ? "" : "s"} ·{" "}
          {formatDate(insights.generatedAt)} · <span className="mono">{insights.model}</span>
        </span>
      </div>
      <p className="rs-summary">{insights.summary}</p>

      <div className="rs-evidence-cols">
        <div>
          <h3 className="rs-subhead">Observed on-chain facts</h3>
          {insights.observedFacts.length ? (
            <ul className="rs-bullets">
              {insights.observedFacts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : (
            <p className="muted small">None listed.</p>
          )}
        </div>
      </div>

      <h3 className="rs-subhead">Self-reported reasons</h3>
      {reported.length ? reported.map((t) => <ThemeCard key={t.title} theme={t} />) : <p className="muted small">None yet.</p>}

      <h3 className="rs-subhead">Hypotheses (need validation)</h3>
      {hypotheses.length ? (
        hypotheses.map((t) => <ThemeCard key={t.title} theme={t} />)
      ) : (
        <p className="muted small">None.</p>
      )}

      <h3 className="rs-subhead">Recommendations</h3>
      {insights.recommendations.length ? (
        <ol className="rs-bullets rs-recs">
          {insights.recommendations.map((r) => (
            <li key={r.text}>
              {r.text}
              {r.themeTitles.length ? <span className="small muted"> — from: {r.themeTitles.join(", ")}</span> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted small">None.</p>
      )}

      <h3 className="rs-subhead">Limitations</h3>
      <ul className="rs-bullets">
        {insights.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}
