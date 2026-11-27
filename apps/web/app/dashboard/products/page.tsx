"use client";

/* eslint-disable @next/next/no-img-element -- Shopify CDN thumbnails */
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { Button, Field, SectionHead } from "@/components/ui";
import { shopTx } from "@/lib/client/chain";
import { api, useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { agentEarnUnits, dollars, pct, usdc } from "@/lib/format";
import { MAX_BUYER_DISCOUNT_PCT } from "@/lib/shopRules";
import type { ProductView } from "@/lib/views";

export default function ProductsPage() {
  const { view, refresh } = useShop();
  if (!view) return null;
  const activeCount = view.products.filter((p) => p.active).length;

  return (
    <div className="pl-wrap">
      <SectionHead
        id="products-title"
        as="h1"
        title="Products and rates"
        lead="Choose what agents may recommend, what they earn, and the discount their buyers get."
      />

      <div className="pl-block dash-cards">
        <section className="pl-card" aria-labelledby="rate-title">
          <h2 id="rate-title" className="t-body">
            Agent commission
          </h2>
          {view.onchain ? (
            <CommissionForm
              currentBps={view.onchain.commissionBps}
              holdSeconds={view.onchain.holdSeconds}
              onDone={refresh}
            />
          ) : (
            <p className="t-small muted">
              <Link href="/dashboard/connect" className="dash-link">
                Create your shop on Solana
              </Link>{" "}
              first.
            </p>
          )}
        </section>
        <section className="pl-card" aria-labelledby="discount-title">
          <h2 id="discount-title" className="t-body">
            Buyer discount
          </h2>
          {view.shop ? (
            <DiscountForm current={view.shop.buyerDiscountPct} onDone={refresh} />
          ) : (
            <p className="t-small muted">
              <Link href="/dashboard/connect" className="dash-link">
                Connect your Shopify store
              </Link>{" "}
              first.
            </p>
          )}
        </section>
      </div>

      <section className="pl-block" aria-labelledby="list-title">
        <h2 id="list-title" className="t-body">
          Products
        </h2>
        <p className="t-small muted dash-products__count">
          {activeCount} of {view.products.length} offered to agents
        </p>
        {view.products.length === 0 ? (
          <p className="t-small muted" style={{ marginTop: 16 }}>
            No products imported yet.{" "}
            <Link href="/dashboard/connect" className="dash-link">
              Connect your store
            </Link>{" "}
            to import them.
          </p>
        ) : (
          <ul className="pl-rows dash-products">
            {view.products.map((p) => (
              <ProductRow
                key={p.id}
                product={p}
                commissionBps={view.onchain?.commissionBps ?? null}
                buyerDiscountPct={view.shop?.buyerDiscountPct ?? 0}
                onDone={refresh}
              />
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
    <form className="pl-form" onSubmit={submit}>
      <Field id="rate" label={`Share of each order, now ${pct(currentBps)}`} suffix="%">
        <input
          id="rate"
          className="pl-input"
          type="number"
          inputMode="decimal"
          min="0.01"
          max="100"
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      <p className="t-small muted">
        Stored in your shop account on chain, so agents can trust it. Applies to orders paid after
        the change.
      </p>
      <div>
        <Button type="submit" disabled={!valid || busy || bps === currentBps}>
          Save on Solana
        </Button>
      </div>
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
    <form className="pl-form" onSubmit={submit}>
      <Field id="discount" label={`Discount on each agent's code, now ${current}%`} suffix="%">
        <input
          id="discount"
          className="pl-input"
          type="number"
          inputMode="numeric"
          min="0"
          max={MAX_BUYER_DISCOUNT_PCT}
          step="1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      <p className="t-small muted">
        Applies to discount codes created after you save. Agents who already have a code keep the
        discount it was created with.
      </p>
      <div>
        <Button type="submit" disabled={!valid || busy || n === current}>
          Save
        </Button>
      </div>
      <TxNotice status={status} />
    </form>
  );
}

function ProductRow({
  product,
  commissionBps,
  buyerDiscountPct,
  onDone,
}: {
  product: ProductView;
  commissionBps: number | null;
  buyerDiscountPct: number;
  onDone: () => Promise<void>;
}) {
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

  const earn =
    product.priceCents !== null && commissionBps !== null
      ? usdc(agentEarnUnits(product.priceCents, commissionBps, buyerDiscountPct))
      : null;

  return (
    <li className={product.active ? "dash-products__row" : "dash-products__row dash-products__row--off"}>
      {product.imageUrl ? (
        <img className="dash-products__thumb" src={product.imageUrl} alt="" loading="lazy" />
      ) : (
        <div className="dash-products__thumb" aria-hidden />
      )}
      <div className="dash-products__text">
        <p className="t-body dash-products__title">{product.title}</p>
        <p className="t-small dash-products__meta">
          <span className="muted">{product.priceCents !== null ? dollars(product.priceCents) : "No price"}</span>
          {earn && <span className="pollen-text num">Agent earns {earn} USDC</span>}
        </p>
        {error && (
          <p className="pl-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
      <label className="t-small dash-products__offer">
        <input
          type="checkbox"
          role="switch"
          className="pl-switch"
          checked={product.active}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
        />
        Offer to agents
      </label>
    </li>
  );
}
