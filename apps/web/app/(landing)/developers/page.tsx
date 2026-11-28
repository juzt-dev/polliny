import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { PublicLedger } from "@/lib/research/contract";
import { Developers } from "../AgentPanel";
import { LiveProvider, type LiveStatus } from "../DemoLive";
import { ArrowRight } from "../Illustrations";
import { SiteFooter, SiteHeader, readLedger } from "../Site";
import "../landing.css";

export const metadata: Metadata = {
  title: "Research API — Polliny",
  description:
    "Five JSON calls under /api/research: analyze a wallet cohort, draft and publish a funded study, run voice interviews, release USDC rewards on devnet.",
};

export default function DevelopersPage() {
  return (
    <Suspense fallback={<DevelopersBody ledger={null} status="loading" />}>
      <LiveDevelopers />
    </Suspense>
  );
}

/** The footer's on-chain accounts read the same public ledger as the home page. */
async function LiveDevelopers() {
  await connection();
  const { ledger, status } = await readLedger();
  return <DevelopersBody ledger={ledger} status={status} />;
}

function DevelopersBody({ ledger, status }: { ledger: PublicLedger | null; status: LiveStatus }) {
  return (
    <LiveProvider initial={ledger} status={status}>
      <div className="pl">
        <SiteHeader />
        <main id="top">
          <Developers />
          <section className="pl-wrap pl-close" aria-labelledby="dev-close-title">
            <div className="pl-sec">
              <h2 id="dev-close-title" className="t-title">
                Try it from the console first.{" "}
                <br />
                <span className="muted">Every call above is what the sponsor console sends.</span>
              </h2>
              <div className="pl-btns">
                <Link href="/research" className="pl-btn pl-btn--primary">
                  Open the sponsor console
                </Link>
                <Link href="/#how" className="pl-btn pl-btn--secondary">
                  How the loop works <ArrowRight />
                </Link>
              </div>
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>
    </LiveProvider>
  );
}
