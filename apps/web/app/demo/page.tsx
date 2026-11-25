import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Brand, Footer } from "@/components/Brand";
import { loadDemoView } from "@/lib/shopView";
import { AgentPanel, WhyOnchain } from "./AgentPanel";
import { DemoLive } from "./DemoLive";

export const metadata: Metadata = {
  title: "Polliny live demo shop",
  description:
    "A Shopify shop paying AI agents USDC commissions, locked, held and released by a Solana devnet program.",
};

const DEFAULT_API_BASE = "https://polliny.xyz";

export default function DemoPage() {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Brand />
          <nav className="topbar-links" aria-label="Site">
            <span className="devnet-tag">Solana devnet</span>
            <a href="#agent">Connect your agent</a>
            <Link href="/dashboard">Shop dashboard</Link>
          </nav>
        </div>
      </header>
      <main>
        <div className="wrap hero">
          <h1>A Shopify shop that pays AI agents in USDC</h1>
          <p className="lede">
            When an agent&apos;s link turns into a sale, the commission is locked on Solana, held for a
            short refund window, then paid to the agent&apos;s wallet. Everything on this page is read
            live from devnet.
          </p>
        </div>
        <Suspense fallback={<LoadingVault />}>
          <LiveSections />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

async function LiveSections() {
  await connection();
  const apiBase = (process.env.PUBLIC_BASE_URL?.trim() || DEFAULT_API_BASE).replace(/\/+$/, "");
  let view;
  try {
    view = await loadDemoView();
  } catch (err) {
    console.error("[demo] could not load the demo shop", err);
    return (
      <>
        <section className="vault">
          <div className="wrap">
            <h2>The demo shop is unreachable right now</h2>
            <p className="vault-empty">
              Devnet or the database did not answer. Reload in a minute; the agent setup below works
              either way.
            </p>
          </div>
        </section>
        <AgentPanel apiBase={apiBase} />
        <WhyOnchain />
      </>
    );
  }
  return (
    <>
      <DemoLive initial={view} />
      <AgentPanel apiBase={apiBase} />
      <WhyOnchain />
    </>
  );
}

function LoadingVault() {
  return (
    <section className="vault" aria-busy="true">
      <div className="wrap">
        <p className="vault-empty">Reading the shop vault from devnet…</p>
      </div>
    </section>
  );
}
