"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { loadHint } from "@/components/console/parts";
import { WalletFixtureProvider, WalletProvider, useWallet } from "@/lib/client/wallet";
import { shortAddr } from "@/lib/format";
import type { MarketMatch, MarketStudy } from "@/lib/research/contract";
import type { DemoStudy } from "@/lib/research/demo";
import { DemoCard } from "./JoinStudy";
import { MarketCard } from "./MarketCard";

const CHECK_ERROR =
  "Couldn’t read your wallet history. The server or the network is slow to answer. Try again in a minute.";

/** The last check's outcome; while one runs, `want` in MarketBody is set. */
type Check =
  | { state: "idle" }
  | { state: "done"; address: string; match: MarketMatch }
  | { state: "error"; message: string };

/**
 * The study market on /join: live, public studies as cards, and "Check my wallet", which
 * connects the wallet (never asks for a signature), scores it against every card and moves
 * the ones it qualifies for to the top. `initial` is null when the server could not read the list.
 */
export function Market(props: { initial: MarketStudy[] | null; demo: DemoStudy | null }) {
  const body = <MarketBody {...props} />;
  // Development only: the same fixed wallet as the console, so the check can be tried without an extension.
  const fixture =
    process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_CONSOLE_FIXTURE_WALLET : undefined;
  if (fixture) return <WalletFixtureProvider address={fixture}>{body}</WalletFixtureProvider>;
  return <WalletProvider>{body}</WalletProvider>;
}

/** The section while the server is still reading the list (the streamed shell of /join). */
export function MarketPending() {
  return (
    <section className="pl-market" aria-labelledby="market-title" aria-busy="true">
      <div className="pl-market__bar">
        <h2 id="market-title" className="t-heading">
          Open studies
        </h2>
      </div>
      <p className="t-small muted">Loading open studies…</p>
    </section>
  );
}

/** The current list; throws the server's reason, the HTTP status, or the network error. */
async function fetchMarket(): Promise<MarketStudy[]> {
  const res = await fetch("/api/research/market", { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { studies?: unknown; error?: unknown } | null;
  if (!res.ok || !Array.isArray(body?.studies)) {
    throw new Error(typeof body?.error === "string" ? body.error : `(${res.status})`);
  }
  return body.studies as MarketStudy[];
}

/**
 * Scores `address` against the market, and reads the list again so the cards match what was
 * scored (a study may have filled up). `fresh` is null when only the list failed: the old one stays.
 */
async function checkWallet(address: string): Promise<{ check: Check; fresh: MarketStudy[] | null }> {
  try {
    const [res, fresh] = await Promise.all([
      fetch("/api/research/market/match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: address }),
      }),
      fetchMarket().catch(() => null),
    ]);
    const body = (await res.json().catch(() => null)) as (Partial<MarketMatch> & { error?: unknown }) | null;
    if (res.status === 429) {
      // The server's own words ("Too many checks. …").
      const message = typeof body?.error === "string" ? body.error : CHECK_ERROR;
      return { check: { state: "error", message }, fresh: null };
    }
    if (!res.ok || !body || body.error || !body.results || typeof body.results !== "object") {
      return { check: { state: "error", message: CHECK_ERROR }, fresh: null };
    }
    return { check: { state: "done", address, match: body as MarketMatch }, fresh };
  } catch {
    return { check: { state: "error", message: CHECK_ERROR }, fresh: null };
  }
}

const subscribeNothing = () => () => {};

function MarketBody({ initial, demo }: { initial: MarketStudy[] | null; demo: DemoStudy | null }) {
  const wallet = useWallet();
  // Server render and first paint assume a wallet, so "Install Phantom" never flashes for people who have one.
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const [studies, setStudies] = useState<MarketStudy[] | null>(initial);
  // "internal" reads as a slow server in loadHint: the only thing the server tells us is that it failed.
  const [listError, setListError] = useState<string | null>(initial === null ? "internal" : null);
  const [reloading, setReloading] = useState(false);
  const [check, setCheck] = useState<Check>({ state: "idle" });
  // Set from the click until the check answers: first the wallet connects, then the check runs.
  const [want, setWant] = useState(false);
  // True while the click's own disconnect/connect calls run; always cleared when they settle.
  const [opening, setOpening] = useState(false);

  async function reload() {
    setReloading(true);
    try {
      setStudies(await fetchMarket());
      setListError(null);
    } catch (err) {
      setListError(err instanceof Error ? err.message : String(err));
    } finally {
      setReloading(false);
    }
  }

  // Connecting is async and the address arrives as new state, so the check runs from here. A wallet
  // switched mid-check drops the stale answer and checks the new address.
  useEffect(() => {
    if (!want || !wallet.address) return;
    let live = true;
    void checkWallet(wallet.address).then(({ check: next, fresh }) => {
      if (!live) return;
      if (fresh) {
        setStudies(fresh);
        setListError(null);
      }
      setCheck(next);
      setWant(false);
    });
    return () => {
      live = false;
    };
  }, [want, wallet.address]);

  /** `again`: "Check another wallet", so the wallet extension asks which account to connect. */
  async function startCheck(again: boolean) {
    setCheck({ state: "idle" });
    setOpening(true);
    try {
      if (again) await wallet.disconnect();
      setWant(true);
      if (again || !wallet.address) await wallet.connect();
    } catch {
      // Closed or refused in the wallet: nothing to check.
      setWant(false);
    } finally {
      setOpening(false);
    }
  }

  const shown = studies ?? [];
  // The demo keeps its own card unless it is already a public study in the list.
  const demoCard = demo && !shown.some((s) => s.id === demo.id) ? demo : null;
  const results = check.state === "done" ? check.match.results : null;
  // After a check, qualifying cards first; the original order holds inside each group.
  const ordered = results
    ? [...shown.filter((s) => results[s.id]?.eligible), ...shown.filter((s) => !results[s.id]?.eligible)]
    : shown;
  // Studies on the page the check scored (a full demo is not scored, so it is left out).
  const scored = results
    ? [...(demoCard ? [demoCard.id] : []), ...shown.map((s) => s.id)].filter((id) => results[id])
    : [];
  const matched = results ? scored.filter((id) => results[id].eligible).length : 0;
  const canCheck = listError === null && (shown.length > 0 || (demoCard !== null && demoCard.slotsLeft > 0));
  // A check only counts as running while an address exists to check. If the wallet ends up with
  // none (connect gave no account, or it was disconnected mid-check), the button is clickable again
  // and its click reconnects. `opening` covers "Check another wallet" between disconnect and connect.
  const busy = opening || wallet.connecting || (want && wallet.address !== null);

  let action;
  if (check.state === "done") {
    action = (
      <p className="pl-market__checked t-small" aria-live="polite">
        <span>
          Checked <span className="mono">{shortAddr(check.address)}</span> · {matched} of {scored.length}{" "}
          {scored.length === 1 ? "study matches" : "studies match"}.
        </span>
        <button type="button" className="pl-quiet" onClick={() => void startCheck(true)}>
          Check another wallet
        </button>
      </p>
    );
  } else if (mounted && !wallet.walletName) {
    action = (
      <a href="https://phantom.com/download" target="_blank" rel="noreferrer" className="pl-btn pl-btn--secondary">
        Install Phantom
      </a>
    );
  } else {
    action = (
      <button
        type="button"
        className="pl-btn pl-btn--secondary"
        onClick={() => void startCheck(false)}
        disabled={busy}
        aria-busy={busy || undefined}
      >
        {busy ? "Checking your wallet…" : "Check my wallet"}
      </button>
    );
  }

  return (
    <section className="pl-market" aria-labelledby="market-title">
      <div className="pl-market__bar">
        <h2 id="market-title" className="t-heading">
          Open studies
        </h2>
        {canCheck ? action : null}
      </div>

      {check.state === "error" ? (
        <p className="t-small pl-check__error" role="alert">
          {check.message}
        </p>
      ) : null}

      {listError !== null ? (
        <div className="pl-card pl-market__error" role="alert">
          <p className="t-small">
            <span className="pl-market__bad">Couldn’t load open studies.</span>{" "}
            <span className="muted">{loadHint(listError)}</span>
          </p>
          <button
            type="button"
            className="pl-btn pl-btn--secondary pl-btn--sm"
            onClick={() => void reload()}
            disabled={reloading}
            aria-busy={reloading || undefined}
          >
            Try again
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="t-body muted">No open studies right now. New ones appear here as projects publish them.</p>
      ) : null}

      {demoCard ? <DemoCard demo={demoCard} match={results?.[demoCard.id]} /> : null}

      {shown.length > 0 ? (
        <ul className="pl-market__grid" aria-label="Open studies">
          {ordered.map((s) => (
            <li key={s.id}>
              <MarketCard study={s} match={results?.[s.id]} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
