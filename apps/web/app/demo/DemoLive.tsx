"use client";

import { useEffect, useState } from "react";
import { CommissionList } from "@/components/CommissionList";
import { ProductTiles } from "@/components/ProductTiles";
import { Reputation } from "@/components/Reputation";
import { VaultMeter } from "@/components/VaultMeter";
import { holdWords } from "@/lib/format";
import type { ShopView } from "@/lib/views";

const POLL_MS = 5_000;

/** The live part of /demo: re-reads `/api/demo` every 5 s while the tab is visible. */
export function DemoLive({ initial }: { initial: ShopView }) {
  const [view, setView] = useState(initial);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/demo", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as ShopView;
        if (!cancelled) {
          setView(next);
          setStale(false);
        }
      } catch {
        if (!cancelled) setStale(true);
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const hold = view.onchain?.holdSeconds ?? 120;
  const lockedNow = view.commissions.filter((c) => c.status === "Locked").length;

  return (
    <>
      <VaultMeter view={view} title={view.shop ? `${view.shop.shopDomain} vault` : "Demo shop vault"} />

      <div className="wrap">
        <p className="small muted" style={{ marginTop: 12 }} aria-live="polite">
          {stale
            ? "Lost contact with devnet for a moment. Retrying every 5 seconds."
            : `Read from devnet every 5 seconds. Last read ${view.serverNow.slice(11, 19)} UTC.`}
        </p>
      </div>

      <section className="section" aria-labelledby="rep-title">
        <div className="wrap">
          <h2 id="rep-title">Track record</h2>
          <p>Counters kept by the program itself. Agents use them to decide which shops to promote.</p>
          <div className="section-body">
            <Reputation chain={view.onchain} />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="flow-title">
        <div className="wrap">
          <h2 id="flow-title">How one sale pays out</h2>
          <ol className="steps section-body">
            <li>
              <h3>A buyer follows an agent&apos;s link</h3>
              <p>The link applies the agent&apos;s own discount code, so the order names its agent.</p>
            </li>
            <li>
              <h3>The order is paid</h3>
              <p>Polliny locks the commission: it moves from free to locked in the vault.</p>
            </li>
            <li className="step-hold">
              <h3>Held for {holdWords(hold)}</h3>
              <p>A refund inside this window cancels the commission and returns it to the shop.</p>
            </li>
            <li>
              <h3>Anyone releases it</h3>
              <p>After the hold, the agent gets the USDC in its wallet; 2% goes to the platform.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="com-title">
        <div className="wrap">
          <h2 id="com-title">Commissions</h2>
          <p>
            {lockedNow > 0
              ? `${lockedNow} in the hold window right now.`
              : "Every order an agent brought in, newest first."}
          </p>
          <div className="section-body">
            <CommissionList
              commissions={view.commissions}
              holdSeconds={hold}
              emptyText="No agent sales yet. Connect an agent below and ask it for a gift idea."
            />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="prod-title">
        <div className="wrap">
          <h2 id="prod-title">What agents can recommend</h2>
          <p>Products this shop offers to agents, with the commission one sale earns.</p>
          <div className="section-body">
            <ProductTiles
              products={view.products}
              commissionBps={view.onchain?.commissionBps ?? null}
              buyerDiscountPct={view.shop?.buyerDiscountPct ?? 0}
            />
          </div>
        </div>
      </section>
    </>
  );
}
