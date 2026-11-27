"use client";

import { Reputation } from "@/components/Reputation";
import { Button, SectionHead, Tag } from "@/components/ui";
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
    <div className="pl-wrap">
      <SectionHead
        id="overview-title"
        as="h1"
        title={view.shop?.shopDomain ?? "Your shop"}
        second={
          steps.every((s) => s.done)
            ? "Agents can find and sell your products. Commissions settle on chain."
            : "A few steps before agents can sell for you."
        }
      />
      <section className="pl-block" aria-labelledby="setup-title">
        <h2 id="setup-title" className="t-small muted">
          Setup
        </h2>
        <ul className="pl-rows pl-checklist">
          {steps.map((s, i) => (
            <li key={s.title}>
              <span
                className={s.done ? "pl-check pl-check--done" : "pl-check"}
                role="img"
                aria-label={`Step ${i + 1}, ${s.done ? "done" : "to do"}`}
              >
                {s.done ? "✓" : i + 1}
              </span>
              <div className="pl-checklist__text">
                <p className="t-body">{s.title}</p>
                <p className="t-small muted">{s.detail}</p>
              </div>
              {s.done ? (
                <Tag tone="neutral">Done</Tag>
              ) : (
                <Button variant="secondary" size="xs" href={s.href}>
                  Open
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <div className="pl-block">
        <VaultMeter view={view} />
      </div>
      <section className="pl-sec pl-block" aria-labelledby="rep-title">
        <SectionHead id="rep-title" title="Track record agents see" />
        <div className="pl-block">
          <Reputation chain={view.onchain} />
        </div>
      </section>
    </div>
  );
}
