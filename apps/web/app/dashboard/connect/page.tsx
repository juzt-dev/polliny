"use client";

import { type FormEvent, useState } from "react";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { shopTx } from "@/lib/client/chain";
import { api, useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { holdWords, pct } from "@/lib/format";
import { DEFAULT_COMMISSION_BPS, DEFAULT_HOLD_SECONDS } from "@/lib/shopRules";

export default function ConnectPage() {
  const { view, refresh } = useShop();
  if (!view) return null;
  return (
    <div className="wrap">
      <h1>Connect your store</h1>
      <p className="lede">
        Two parts: your shop account on Solana, which holds the commission budget, and the Shopify
        custom app Polliny uses to read products and orders.
      </p>
      <section className="panel" aria-labelledby="chain-title">
        <h2 id="chain-title">1. Shop account on Solana</h2>
        {view.onchain ? (
          <p className="notice notice-ok">
            Created. Commission {pct(view.onchain.commissionBps)}, hold window{" "}
            {holdWords(view.onchain.holdSeconds)}. Change the rate on the Products page.
          </p>
        ) : (
          <CreateShopForm onDone={refresh} />
        )}
      </section>
      <section className="panel" aria-labelledby="shopify-title">
        <h2 id="shopify-title">2. Shopify store</h2>
        <ShopifyForm
          disabled={!view.onchain}
          connectedDomain={view.shop?.credentialsSaved ? view.shop.shopDomain : null}
          onDone={refresh}
        />
      </section>
    </div>
  );
}

function CreateShopForm({ onDone }: { onDone: () => Promise<void> }) {
  const wallet = useWallet();
  const [commission, setCommission] = useState(String(DEFAULT_COMMISSION_BPS / 100));
  const [hold, setHold] = useState(String(DEFAULT_HOLD_SECONDS));
  const { status, run, busy } = useTxRunner(onDone);

  const bps = Math.round(Number(commission) * 100);
  const holdSeconds = Number(hold);
  const valid =
    commission.trim() !== "" &&
    Number.isFinite(bps) &&
    bps > 0 &&
    bps <= 10_000 &&
    Number.isInteger(holdSeconds) &&
    holdSeconds >= 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    void run("Approve in your wallet, then wait for devnet to confirm…", "Shop created on Solana.", () =>
      shopTx.createShop(wallet, bps, holdSeconds),
    );
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <div className="field">
          <label htmlFor="commission">Commission</label>
          <span className="suffix-input">
            <input
              id="commission"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="100"
              step="0.01"
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
            />
            %
          </span>
        </div>
        <div className="field">
          <label htmlFor="hold">Hold window</label>
          <span className="suffix-input">
            <input
              id="hold"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={hold}
              onChange={(e) => setHold(e.target.value)}
            />
            seconds
          </span>
        </div>
      </div>
      <p className="small muted">
        Agents earn this share of each order they bring, after the buyer&apos;s discount and before tax
        and shipping. Refunds inside the hold window cancel the commission. The demo shop uses 15%
        and 120 seconds; a real shop would match its return policy.
      </p>
      <div>
        <button type="submit" className="btn" disabled={!valid || busy}>
          Create shop on Solana
        </button>
      </div>
      <TxNotice status={status} />
    </form>
  );
}

function ShopifyForm({
  disabled,
  connectedDomain,
  onDone,
}: {
  disabled: boolean;
  connectedDomain: string | null;
  onDone: () => Promise<void>;
}) {
  const [domain, setDomain] = useState(connectedDomain ?? "");
  const [token, setToken] = useState("");
  const [secret, setSecret] = useState("");
  const { status, runCall, busy } = useTxRunner(onDone);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void runCall("Saving, subscribing to order webhooks and importing products…", async () => {
      const res = await api<{ shopDomain: string; productsSynced: number }>("POST", "/api/shop/connect", {
        shopDomain: domain,
        accessToken: token,
        webhookSecret: secret,
      });
      setToken("");
      setSecret("");
      return `Connected ${res.shopDomain}. Imported ${res.productsSynced} products. Switch on the ones agents may sell on the Products page.`;
    });
  };

  return (
    <form className="form" onSubmit={submit}>
      {connectedDomain && (
        <p className="notice notice-ok">
          Connected to {connectedDomain}. Saving again replaces the stored token and secret.
        </p>
      )}
      <p className="small muted">
        In Shopify admin: Settings, Apps and sales channels, Develop apps, Create an app. Give it the
        read_products, read_orders and write_discounts Admin API scopes, install it, then copy the Admin
        API access token and the API secret key. Polliny stores both on the server and never shows
        them again.
      </p>
      <div className="field">
        <label htmlFor="domain">Store domain</label>
        <input
          id="domain"
          type="text"
          placeholder="your-store.myshopify.com"
          autoComplete="off"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="token">Admin API access token</label>
        <input
          id="token"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="secret">API secret key</label>
        <span className="hint">Used to check that webhooks really come from Shopify.</span>
        <input
          id="secret"
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          required
        />
      </div>
      <div>
        <button type="submit" className="btn" disabled={disabled || busy}>
          {connectedDomain ? "Save and re-import products" : "Connect store"}
        </button>
        {disabled && <p className="small muted" style={{ marginTop: 8 }}>Create the shop on Solana first.</p>}
      </div>
      <TxNotice status={status} />
    </form>
  );
}
