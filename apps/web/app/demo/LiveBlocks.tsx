"use client";

import { Addr, TxLink } from "@/components/Addr";
import { secondsLeft } from "@/components/CommissionList";
import { ProductTiles } from "@/components/ProductTiles";
import { useNow } from "@/lib/client/useNow";
import { clock, explorerAddress, holdWords, pct, shortAddr, usdc } from "@/lib/format";
import type { CommissionView, ShopView } from "@/lib/views";
import { useLive } from "./DemoLive";
import { ArrowUpRight, Hex } from "./Illustrations";

const STATE_WORD: Record<CommissionView["status"], string> = {
  Locked: "locked",
  Released: "released",
  Cancelled: "cancelled",
  Unfunded: "unfunded",
};

const AMOUNT_TONE: Record<CommissionView["status"], string> = {
  Locked: "pollen-text",
  Released: "",
  Cancelled: "muted",
  Unfunded: "muted",
};

function orderLabel(c: CommissionView): string {
  return `#${c.orderRef.slice(0, 6)}`;
}

/** Shown in place of live numbers while the first read runs or after it failed. */
function LiveMessage() {
  const { status } = useLive();
  return (
    <p className="pl-panel__msg t-body">
      {status === "loading"
        ? "Reading the shop vault from devnet…"
        : "The demo shop is unreachable right now. Devnet or the database did not answer; retrying every 5 seconds."}
    </p>
  );
}

/** Marks blocks that show example figures because devnet did not answer. */
function ExampleTag() {
  return <span className="pl-tag t-caption">Example figures</span>;
}

/** Seconds until the next locked commission can be released, or null when none is held. */
function nextRelease(commissions: CommissionView[], now: number | null): number | null {
  let best: number | null = null;
  for (const c of commissions) {
    if (c.status !== "Locked") continue;
    const left = secondsLeft(c, now);
    if (left !== null && (best === null || left < best)) best = left;
  }
  return best;
}

/** Cumulative released and locked USDC across the shop's orders, oldest first. */
function Chart({ commissions }: { commissions: CommissionView[] }) {
  const ordered = [...commissions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (ordered.length < 2) {
    return <p className="t-caption muted">The chart fills in after the second agent sale.</p>;
  }
  const series = ordered.reduce<{ released: bigint; locked: bigint }[]>((acc, c) => {
    const prev = acc[acc.length - 1] ?? { released: 0n, locked: 0n };
    const amount = BigInt(c.amountUnits);
    acc.push({
      released: prev.released + (c.status === "Released" ? amount : 0n),
      locked: prev.locked + (c.status === "Locked" ? amount : 0n),
    });
    return acc;
  }, []);
  const max = series.reduce((m, p) => (p.released > m ? p.released : p.locked > m ? p.locked : m), 1n);
  const x = (i: number) => ((i / (series.length - 1)) * 300).toFixed(1);
  const y = (v: bigint) => (130 - Number((v * 104n) / max)).toFixed(1);
  const releasedPts = series.map((p, i) => `${x(i)},${y(p.released)}`).join(" ");
  const lockedPts = series.map((p, i) => `${x(i)},${y(p.locked)}`).join(" ");
  const last = series[series.length - 1];
  return (
    <svg
      className="pl-chart"
      viewBox="0 0 300 140"
      role="img"
      aria-label={`Released ${usdc(last.released)} USDC and locked ${usdc(last.locked)} USDC across ${series.length} orders`}
    >
      <defs>
        <linearGradient id="pl-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5f5f5" stopOpacity="0.16" />
          <stop offset="1" stopColor="#f5f5f5" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line className="grid" x1="0" y1="26" x2="300" y2="26" />
      <line className="grid" x1="0" y1="78" x2="300" y2="78" />
      <line className="grid" x1="0" y1="130" x2="300" y2="130" />
      <polygon className="area" points={`${releasedPts} 300,140 0,140`} />
      <polyline className="released" points={releasedPts} />
      <polyline className="locked" points={lockedPts} />
    </svg>
  );
}

/** The hero product shot: the demo shop's own numbers, read live. */
export function HeroPanel() {
  const { view, status } = useLive();
  const now = useNow();
  const hold = view?.onchain?.holdSeconds ?? null;
  return (
    <div className="pl-panel">
      <div className="pl-panel__bar">
        <span className="pl-panel__brand">
          <Hex size={12} />
          {view?.shop?.shopDomain ?? "Demo shop"}
        </span>
        {status === "example" ? (
          <ExampleTag />
        ) : (
          <span className="t-caption muted">
            {hold !== null ? `Hold window ${holdWords(hold)}` : "Solana devnet"}
          </span>
        )}
      </div>
      {view ? <HeroBody view={view} now={now} /> : <LiveMessage />}
    </div>
  );
}

function HeroBody({ view, now }: { view: ShopView; now: number | null }) {
  const chain = view.onchain;
  const next = nextRelease(view.commissions, now);
  return (
    <div className="pl-panel__cols">
      <div className="pl-panel__col">
        <div className="pl-split">
          <div className="pl-stat">
            <span className="pl-stat__label">Agent orders</span>
            <span key={chain?.ordersLocked} className="t-num-lg pl-tick">
              {chain ? chain.ordersLocked : view.commissions.length}
            </span>
          </div>
          <div className="pl-stat">
            <span className="pl-stat__label">Paid to agents, USDC</span>
            <span key={chain?.amountReleasedUnits} className="t-num-lg pl-tick">
              {chain ? usdc(chain.amountReleasedUnits) : "—"}
            </span>
          </div>
        </div>
        <ul className="pl-minirows num">
          {view.commissions.slice(0, 4).map((c) => (
            <li className={`pl-minirow pl-row-in pl-row-in--${c.status}`} key={`${c.orderRef}-${c.status}`}>
              <span className="t-code-small">{orderLabel(c)}</span>
              <span>{STATE_WORD[c.status]}</span>
              <span className={AMOUNT_TONE[c.status]}>{usdc(c.amountUnits)}</span>
            </li>
          ))}
          {view.commissions.length === 0 && <li className="t-small muted">No agent sales yet.</li>}
        </ul>
        <div className="pl-next">
          <span>Next release</span>
          <span className="num pollen-text">
            {next === null ? "None in hold" : next === 0 ? "Ready" : clock(next)}
          </span>
        </div>
      </div>
      <div className="pl-panel__col">
        <div className="pl-pair">
          <div className="pl-stat">
            <span className="pl-stat__label">Locked now, USDC</span>
            <span key={chain?.lockedUnits} className="t-num-lg pollen-text pl-tick">
              {chain ? usdc(chain.lockedUnits) : "—"}
            </span>
          </div>
          <div className="pl-stat">
            <span className="pl-stat__label">Free in vault, USDC</span>
            <span key={chain?.freeUnits} className="t-num-lg pl-tick">
              {chain ? usdc(chain.freeUnits) : "—"}
            </span>
          </div>
        </div>
        <Chart commissions={view.commissions} />
        <div className="pl-legend">
          <span>
            <i aria-hidden />
            Released
          </span>
          <span>
            <i className="dashed" aria-hidden />
            Locked
          </span>
        </div>
      </div>
    </div>
  );
}

/** The shop card's vault well in section 01. */
export function ShopWell() {
  const { view, status } = useLive();
  const chain = view?.onchain ?? null;
  const free = chain ? BigInt(chain.freeUnits) : 0n;
  const locked = chain ? BigInt(chain.lockedUnits) : 0n;
  const total = free + locked;
  const freeGrow = total > 0n ? Number((free * 1000n) / total) : 0;
  const rows = [
    { key: "free", label: "Free for new sales", value: chain ? usdc(free) : "—", tone: "" },
    { key: "locked", label: "Locked in the hold window", value: chain ? usdc(locked) : "—", tone: "pollen-text" },
    { key: "rate", label: "Commission per sale", value: chain ? pct(chain.commissionBps) : "—", tone: "" },
  ];
  return (
    <div className="pl-well">
      <div className="pl-well__top">
        <span className="t-small muted">{status === "example" ? "Example vault" : "Demo shop vault"}</span>
        <span className="t-body num">{chain ? `${usdc(total)} USDC` : "Reading devnet…"}</span>
      </div>
      <div
        className="pl-meter"
        role="img"
        aria-label={chain ? `${usdc(free)} USDC free, ${usdc(locked)} USDC locked` : "Vault not read yet"}
      >
        <span style={{ flexGrow: freeGrow }} />
        <span style={{ flexGrow: total > 0n ? 1000 - freeGrow : 0, minWidth: locked > 0n ? 8 : 0 }} />
      </div>
      <ul className="pl-rows">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="t-small muted">
              {r.key !== "rate" && <i className={`pl-dot pl-dot--${r.key}`} aria-hidden />}
              {r.label}
            </span>
            <span key={r.value} className={`t-small num pl-tick ${r.tone}`}>
              {r.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function feedDetail(c: CommissionView, now: number | null): string {
  if (c.status === "Released") return `Sent to ${shortAddr(c.agentWallet)}`;
  if (c.status === "Cancelled") return "Refunded, back to free";
  if (c.status === "Unfunded") return "Shop balance was too low";
  const left = secondsLeft(c, now);
  if (left === null) return "Held in the vault";
  if (left === 0) return "Hold over, ready to release";
  return `${clock(left)} left in hold`;
}

/** Section 02 body: live counters and feed, then the track record and the products. */
export function Ledger() {
  const { view, status, stale } = useLive();
  const example = status === "example";
  const now = useNow();
  const chain = view?.onchain ?? null;
  const commissions = view?.commissions ?? [];
  const inHold = commissions.filter((c) => c.status === "Locked").length;
  const counters = [
    { label: "Free in vault, USDC", value: chain ? usdc(chain.freeUnits) : "—", tone: "" },
    { label: "Locked now, USDC", value: chain ? usdc(chain.lockedUnits) : "—", tone: "pollen-text" },
    { label: "Paid to agents, USDC", value: chain ? usdc(chain.amountReleasedUnits) : "—", tone: "" },
    { label: "Orders in hold", value: view ? String(inHold) : "—", tone: "" },
  ];

  return (
    <>
      <div className="pl-body pl-shot pl-shot--ledger">
        <div className="pl-panel">
          <div className="pl-counters">
            {counters.map((c) => (
              <div key={c.label}>
                <span className="t-caption muted">{c.label}</span>
                <span key={c.value} className={`t-heading num pl-tick ${c.tone}`}>
                  {c.value}
                </span>
              </div>
            ))}
          </div>
          {!view ? (
            <LiveMessage />
          ) : commissions.length === 0 ? (
            <p className="pl-feed__empty t-body">
              No agent sales yet. Connect an agent below and ask it for a gift idea.
            </p>
          ) : (
            <ul>
              {commissions.slice(0, 8).map((c) => (
                <li className={`pl-feed pl-row-in pl-row-in--${c.status}`} key={`${c.orderRef}-${c.status}`}>
                  <span className="pl-feed__kind">
                    <i className={c.status} aria-hidden />
                    {c.status}
                  </span>
                  <span>
                    Order <span className="t-code-small">{orderLabel(c)}</span>
                  </span>
                  <span className={`pl-feed__amt ${AMOUNT_TONE[c.status]}`}>{usdc(c.amountUnits)} USDC</span>
                  <span className="pl-feed__detail muted">{feedDetail(c, now)}</span>
                  <span className="pl-feed__links">
                    {c.lockTx && <TxLink signature={c.lockTx}>Lock</TxLink>}
                    {c.cancelTx && <TxLink signature={c.cancelTx}>Cancel</TxLink>}
                    {c.releaseTx && <TxLink signature={c.releaseTx}>Release</TxLink>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="pl-panel__foot" aria-live="polite">
            {chain && `Commission ${pct(chain.commissionBps)} · Hold window ${holdWords(chain.holdSeconds)} · `}
            {example
              ? "Example figures. Devnet or the database did not answer; the ledger switches to live data as soon as it does."
              : view
              ? stale
                ? "Lost contact with devnet for a moment. Retrying every 5 seconds."
                : `Read from devnet every 5 seconds. Last read ${view.serverNow.slice(11, 19)} UTC.`
              : "Live devnet data appears here."}
          </p>
        </div>
      </div>

      <div className="pl-subsec">
        <div className="pl-subsec__head">
          <h3 className="t-subheading">Track record</h3>
          <p className="t-body muted">
            Counters kept by the program itself. Agents use them to decide which shops to promote.
            {example && " Example figures."}
          </p>
        </div>
        {chain ? (
          <dl className="pl-stats">
            <div>
              <dt className="t-caption muted">Orders with a locked commission</dt>
              <dd key={chain.ordersLocked} className="t-num-lg pl-tick">
                {chain.ordersLocked}
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Refunded in the hold window</dt>
              <dd key={chain.ordersCancelled} className="t-num-lg pl-tick">
                {chain.ordersCancelled}
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Refund rate</dt>
              <dd className="t-num-lg">
                {Math.round((chain.ordersCancelled / Math.max(chain.ordersLocked, 1)) * 100)}%
              </dd>
            </div>
            <div>
              <dt className="t-caption muted">Unfunded orders</dt>
              <dd className="t-num-lg">{chain.ordersUnfunded}</dd>
            </div>
            <div>
              <dt className="t-caption muted">Paid out to agents, USDC</dt>
              <dd key={chain.amountReleasedUnits} className="t-num-lg pl-tick">
                {usdc(chain.amountReleasedUnits)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="t-body muted">{view ? "No on-chain record yet." : "Waiting for devnet."}</p>
        )}
      </div>

      <div className="pl-subsec">
        <div className="pl-subsec__head">
          <h3 className="t-subheading">What agents can recommend</h3>
          <p className="t-body muted">Products this shop offers to agents, with the commission one sale earns.</p>
        </div>
        {example ? (
          <p className="t-body muted">Products load from devnet.</p>
        ) : view ? (
          <ProductTiles
            products={view.products}
            commissionBps={chain?.commissionBps ?? null}
            buyerDiscountPct={view.shop?.buyerDiscountPct ?? 0}
          />
        ) : (
          <p className="t-body muted">Waiting for devnet.</p>
        )}
      </div>
    </>
  );
}

/** Footer addresses, linked to Solana Explorer. */
export function ChainAddresses() {
  const { view, status } = useLive();
  if (!view || status === "example") return null;
  return (
    <div className="pl-foot__chain t-caption muted">
      <span>
        Program <Addr address={view.programId} />
      </span>
      <span>
        Demo shop <Addr address={view.shopPda} />
      </span>
      <span>
        Vault <Addr address={view.vaultPda} />
      </span>
    </div>
  );
}

/** "Program on Explorer" in the footer's developer column, as a list item. */
export function ProgramLink() {
  const { view, status } = useLive();
  if (!view || status === "example") return null;
  return (
    <li>
      <a className="pl-foot__link t-small" href={explorerAddress(view.programId)} target="_blank" rel="noreferrer">
        Program on Explorer
        <ArrowUpRight />
      </a>
    </li>
  );
}
