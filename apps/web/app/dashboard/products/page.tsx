"use client";

/* eslint-disable @next/next/no-img-element -- Shopify CDN thumbnails */
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { shopTx } from "@/lib/client/chain";
import { api, useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { dollars, pct } from "@/lib/format";
import { MAX_BUYER_DISCOUNT_PCT } from "@/lib/shopRules";
import type { ProductView } from "@/lib/views";

export default function ProductsPage() {
  const { view, refresh } = useShop();
  if (!view) return null;
  const activeCount = view.products.filter((p) => p.active).length;

  return (
    <div className="wrap">
      <h1>Products and rates</h1>
      <p className="lede">
        Choose what agents may recommend, what they earn, and the discount their buyers get.
      </p>

      <div className="balances panel">
        <section aria-labelledby="rate-title">
          <h2 id="rate-title">Agent commission</h2>
          {view.onchain ? (
            <CommissionForm
              currentBps={view.onchain.commissionBps}
              holdSeconds={view.onchain.holdSeconds}
              onDone={refresh}
            />
          ) : (
            <p className="muted">
              <Link href="/dashboard/connect">Create your shop on Solana</Link> first.
            </p>
          )}
        </section>
        <section aria-labelledby="discount-title">
          <h2 id="discount-title">Buyer discount</h2>
          {view.shop ? (
            <DiscountForm current={view.shop.buyerDiscountPct} onDone={refresh} />
          ) : (
            <p className="muted">
              <Link href="/dashboard/connect">Connect your Shopify store</Link> first.
            </p>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="list-title">
        <h2 id="list-title">
          Products{" "}
          <span className="muted small">
            {activeCount} of {view.products.length} offered to agents
          </span>
        </h2>
        {view.products.length === 0 ? (
          <p className="muted">
            No products imported yet. <Link href="/dashboard/connect">Connect your store</Link> to
            import them.
          </p>
        ) : (
          <ul className="product-rows">
            {view.products.map((p) => (
              <ProductRow key={p.id} product={p} onDone={refresh} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CommissionForm({
  currentBps,
  holdSeconds,
  onDone,
}: {
  currentBps: number;
  holdSeconds: number;
  onDone: () => Promise<void>;
}) {
  const wallet = useWallet();
  const [value, setValue] = useState(String(currentBps / 100));
  const { status, run, busy } = useTxRunner(onDone);
  const bps = Math.round(Number(value) * 100);
  const valid = value.trim() !== "" && Number.isFinite(bps) && bps > 0 && bps <= 10_000;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    void run("Approve in your wallet, then wait for devnet to confirm…", `Commission set to ${pct(bps)}.`, () =>
      shopTx.updateShop(wallet, bps, holdSeconds),
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <div className="field">
          <label htmlFor="rate">Share of each order, now {pct(currentBps)}</label>
          <span className="suffix-input">
            <input
              id="rate"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="100"
              step="0.01"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            %
          </span>
        </div>
        <button type="submit" className="btn" disabled={!valid || busy || bps === currentBps}>
          Save on Solana
        </button>
      </div>
      <p className="small muted">
        Stored in your shop account on chain, so agents can trust it. Applies to orders paid after
        the change.
      </p>
      <TxNotice status={status} />
    </form>
  );
}

function DiscountForm({ current, onDone }: { current: number; onDone: () => Promise<void> }) {
  const [value, setValue] = useState(String(current));
  const { status, runCall, busy } = useTxRunner(onDone);
  const n = Number(value);
  const valid = /^\d+$/.test(value.trim()) && n >= 0 && n <= MAX_BUYER_DISCOUNT_PCT;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    void runCall("Saving…", async () => {
      await api("PATCH", "/api/shop/settings", { buyerDiscountPct: n });
      return `Buyer discount set to ${n}%.`;
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <div className="field">
          <label htmlFor="discount">Discount on each agent&apos;s code, now {current}%</label>
          <span className="suffix-input">
            <input
              id="discount"
              type="number"
              inputMode="numeric"
              min="0"
              max={MAX_BUYER_DISCOUNT_PCT}
              step="1"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            %
          </span>
        </div>
        <button type="submit" className="btn" disabled={!valid || busy || n === current}>
          Save
        </button>
      </div>
      <p className="small muted">
        Applies to discount codes created after you save. Agents who already have a code keep the
        discount it was created with.
      </p>
      <TxNotice status={status} />
    </form>
  );
}

function ProductRow({ product, onDone }: { product: ProductView; onDone: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = async (active: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api("PATCH", `/api/shop/products/${product.id}`, { active });
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="product-row">
      {product.imageUrl ? <img src={product.imageUrl} alt="" loading="lazy" /> : <span className="noimg" />}
      <span>
        <strong>{product.title}</strong>
        {error && (
          <span className="small" style={{ display: "block", color: "var(--old-rust)" }} role="alert">
            {error}
          </span>
        )}
      </span>
      <span className="small">{product.priceCents !== null ? dollars(product.priceCents) : "No price"}</span>
      <label className="toggle">
        <input
          type="checkbox"
          checked={product.active}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
        />
        Offer to agents
      </label>
    </li>
  );
}
