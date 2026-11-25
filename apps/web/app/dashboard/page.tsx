"use client";

import Link from "next/link";
import { Reputation } from "@/components/Reputation";
import { VaultMeter } from "@/components/VaultMeter";
import { useShop } from "@/lib/client/shop";

export default function OverviewPage() {
  const { view } = useShop();
  if (!view) return null;

  const steps = [
    {
      done: view.onchain !== null,
      title: "Create your shop on Solana",
      detail: "Sets the commission rate and hold window, and opens your USDC vault.",
      href: "/dashboard/connect",
    },
    {
      done: view.shop?.credentialsSaved ?? false,
      title: "Connect your Shopify store",
      detail: "Imports products and listens for paid, cancelled and refunded orders.",
      href: "/dashboard/connect",
    },
    {
      done: view.products.some((p) => p.active),
      title: "Choose products for agents",
      detail: "Only the products you switch on appear in agent searches.",
      href: "/dashboard/products",
    },
    {
      done: view.onchain !== null && BigInt(view.onchain.freeUnits) > 0n,
      title: "Fund the vault",
      detail: "Commissions are locked from this balance when an order is paid.",
      href: "/dashboard/budget",
    },
  ];

  return (
    <>
      <div className="wrap">
        <h1>{view.shop?.shopDomain ?? "Your shop"}</h1>
        <p className="lede">
          {steps.every((s) => s.done)
            ? "Agents can find and sell your products. Commissions settle on chain."
            : "A few steps before agents can sell for you."}
        </p>
        <section className="panel" aria-labelledby="setup-title">
          <h2 id="setup-title">Setup</h2>
          <ol className="checklist">
            {steps.map((s, i) => (
              <li key={s.title}>
                <span className={`check ${s.done ? "check-done" : ""}`} aria-label={s.done ? "Done" : "To do"}>
                  {s.done ? "✓" : i + 1}
                </span>
                <span>
                  <strong>{s.title}</strong>
                  <br />
                  <span className="small muted">{s.detail}</span>
                </span>
                {!s.done && (
                  <Link className="btn btn-quiet btn-small" href={s.href}>
                    Open
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div style={{ marginTop: 40 }}>
        <VaultMeter view={view} />
      </div>
      <div className="wrap">
        <section className="panel" aria-labelledby="rep-title">
          <h2 id="rep-title">Track record agents see</h2>
          <Reputation chain={view.onchain} />
        </section>
      </div>
    </>
  );
}
