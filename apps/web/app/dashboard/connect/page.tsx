"use client";

import { type FormEvent, useState } from "react";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { Button, Field, SectionHead } from "@/components/ui";
import { shopTx } from "@/lib/client/chain";
import { api, useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { holdWords, pct } from "@/lib/format";
import { DEFAULT_COMMISSION_BPS, DEFAULT_HOLD_SECONDS } from "@/lib/shopRules";

export default function ConnectPage() {
  const { view, refresh } = useShop();
  if (!view) return null;
  return (
    <div className="pl-wrap">
      <SectionHead
        id="connect-title"
        as="h1"
        title="Connect your store"
        second="Two parts"
        lead="Your shop account on Solana, which holds the commission budget, and the Shopify custom app Polliny uses to read products and orders."
      />
      <ol className="pl-setup">
        <li>
          <h2 id="chain-title" className="t-body">
            Shop account on Solana
          </h2>
          {view.onchain ? (
            <p className="pl-notice pl-notice--ok">
              Created. Commission {pct(view.onchain.commissionBps)}, hold window{" "}
              {holdWords(view.onchain.holdSeconds)}. Change the rate on the Products page.
            </p>
          ) : (
            <CreateShopForm onDone={refresh} />
          )}
        </li>
        <li>
          <h2 id="shopify-title" className="t-body">
            Shopify store
          </h2>
          <ShopifyForm
            disabled={!view.onchain}
            connectedDomain={view.shop?.credentialsSaved ? view.shop.shopDomain : null}
            onDone={refresh}
          />
        </li>
      </ol>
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
    <form className="pl-form" onSubmit={submit}>
      <div className="pl-form__row">
        <Field id="commission" label="Commission" suffix="%">
          <input
            id="commission"
            className="pl-input"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="100"
            step="0.01"
            value={commission}
            onChange={(e) => setCommission(e.target.value)}
          />
        </Field>
        <Field id="hold" label="Hold window" suffix="seconds">
          <input
            id="hold"
            className="pl-input"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={hold}
            onChange={(e) => setHold(e.target.value)}
          />
        </Field>
      </div>
      <p className="t-small muted">
        Agents earn this share of each order they bring, after the buyer&apos;s discount and before tax
        and shipping. Refunds inside the hold window cancel the commission. The demo shop uses 15%
        and 120 seconds; a real shop would match its return policy.
      </p>
      <div>
        <Button type="submit" disabled={!valid || busy}>
          Create shop on Solana
        </Button>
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
    <form className="pl-form" onSubmit={submit}>
      {connectedDomain && (
        <p className="pl-notice pl-notice--ok">
          Connected to {connectedDomain}. Saving again replaces the stored token and secret.
        </p>
      )}
      <p className="t-small muted">
        In Shopify admin: Settings, Apps and sales channels, Develop apps, Create an app. Give it the
        read_products, read_orders and write_discounts Admin API scopes, install it, then copy the Admin
        API access token and the API secret key. Polliny stores both on the server and never shows
        them again.
      </p>
      <Field id="domain" label="Store domain">
        <input
          id="domain"
          className="pl-input"
          type="text"
          placeholder="your-store.myshopify.com"
          autoComplete="off"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          required
        />
      </Field>
      <Field id="token" label="Admin API access token">
        <input
          id="token"
          className="pl-input"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
        />
      </Field>
      <Field id="secret" label="API secret key" hint="Used to check that webhooks really come from Shopify.">
        <input
          id="secret"
          className="pl-input"
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          required
        />
      </Field>
      <div>
        <Button
          type="submit"
          disabled={disabled || busy}
          aria-describedby={disabled ? "shopify-disabled-note" : undefined}
        >
          {connectedDomain ? "Save and re-import products" : "Connect store"}
        </Button>
        {disabled && (
          <p id="shopify-disabled-note" className="t-small muted dash-connect__note">
            Create the shop on Solana first.
          </p>
        )}
      </div>
      <TxNotice status={status} />
    </form>
  );
}
