"use client";

import { TxLink } from "@/components/Addr";
import { Figure, SourceChip, StatusPill } from "@/components/research/bits";
import { Tag } from "@/components/ui";
import { formatDate } from "@/lib/client/research";
import type { Insights, Report, Theme } from "@/lib/research/contract";
import { shortAddr, usdc } from "@/lib/format";

export function LedgerView({ ledger }: { ledger: Report["ledger"] }) {
  return (
    <section className="pl-card rs-card" aria-labelledby="rs-ledger-title">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Rewards ledger</p>
          <h2 id="rs-ledger-title" className="t-heading">
            Funded, reserved and paid
          </h2>
        </div>
        <SourceChip kind="rewards" network="devnet" />
      </div>
      <dl className="rs-stats">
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
        <p className="t-small muted">No rewards yet.</p>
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
                  <td className="t-code-small" title={row.wallet}>
                    {shortAddr(row.wallet)}
                  </td>
                  <td>
                    <StatusPill status={row.status} />
                    {row.error ? <div className="t-caption muted">{row.error}</div> : null}
                  </td>
                  <td className="num">{usdc(row.amountUnits)} USDC</td>
                  <td>
                    <span className="rs-txs">
                      {row.lockTx ? <TxLink signature={row.lockTx}>allocate</TxLink> : null}
                      {row.releaseTx ? <TxLink signature={row.releaseTx}>payout</TxLink> : null}
                      {!row.lockTx && !row.releaseTx ? <span className="muted">—</span> : null}
                    </span>
                  </td>
                  <td className="muted">{formatDate(row.createdAt)}</td>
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
      <div className="rs-theme__head">
        {theme.kind === "self_reported" ? <Tag>Self-reported</Tag> : <Tag tone="neutral">Hypothesis</Tag>}
        <h4 className="t-body">{theme.title}</h4>
        <span className="t-caption muted">
          {theme.participantCount} participant{theme.participantCount === 1 ? "" : "s"} with verified quotes
        </span>
      </div>
      <p className="t-small muted">{theme.description}</p>
      {theme.evidence.length > 0 ? (
        <ul className="rs-quotes">
          {theme.evidence.map((e, i) => (
            <li key={i} className={e.verified ? "rs-quote" : "rs-quote rs-quote--unverified"}>
              <blockquote className="t-small">“{e.quote}”</blockquote>
              <span className="t-caption">
                {e.verified ? (
                  <span className="pollen-text">✓ Found verbatim in transcript</span>
                ) : (
                  <span className="muted">⚠ Not found in any transcript, do not rely on it</span>
                )}{" "}
                <span className="muted mono">session {e.sessionId.slice(0, 8)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {unverified > 0 ? (
        <p className="t-caption muted">{unverified} quote(s) could not be matched to a transcript.</p>
      ) : null}
    </article>
  );
}

export function InsightsView({ insights }: { insights: Insights }) {
  const reported = insights.themes.filter((t) => t.kind === "self_reported");
  const hypotheses = insights.themes.filter((t) => t.kind === "hypothesis");
  return (
    <section className="pl-card rs-card" aria-labelledby="rs-insights-title">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Research findings · from completed interviews</p>
          <h2 id="rs-insights-title" className="t-heading">
            What participants told us
          </h2>
        </div>
        <span className="t-caption muted">
          {insights.transcriptCount} transcript{insights.transcriptCount === 1 ? "" : "s"} ·{" "}
          {formatDate(insights.generatedAt)} · <span className="mono">{insights.model}</span>
        </span>
      </div>
      <p className="t-lead">{insights.summary}</p>

      <div>
        <h3 className="t-body rs-subhead">Observed on-chain facts</h3>
        {insights.observedFacts.length ? (
          <ul className="rs-list t-small">
            {insights.observedFacts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : (
          <p className="t-small muted">None listed.</p>
        )}
      </div>

      <div>
        <h3 className="t-body rs-subhead">Self-reported reasons</h3>
        {reported.length ? (
          reported.map((t) => <ThemeCard key={t.title} theme={t} />)
        ) : (
          <p className="t-small muted">None yet.</p>
        )}
      </div>

      <div>
        <h3 className="t-body rs-subhead">Hypotheses, need validation</h3>
        {hypotheses.length ? (
          hypotheses.map((t) => <ThemeCard key={t.title} theme={t} />)
        ) : (
          <p className="t-small muted">None.</p>
        )}
      </div>

      <div>
        <h3 className="t-body rs-subhead">Recommendations</h3>
        {insights.recommendations.length ? (
          <ol className="rs-list t-small">
            {insights.recommendations.map((r) => (
              <li key={r.text}>
                {r.text}
                {r.themeTitles.length ? <span className="muted"> (from: {r.themeTitles.join(", ")})</span> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="t-small muted">None.</p>
        )}
      </div>

      <div>
        <h3 className="t-body rs-subhead">Limitations</h3>
        <ul className="rs-list t-small">
          {insights.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
