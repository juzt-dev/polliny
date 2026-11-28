import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import type { PublicLedger } from "@/lib/research/contract";
import { LiveProvider, type LiveStatus } from "../DemoLive";
import { LedgerView } from "../LedgerView";
import { SiteFooter, SiteHeader, readLedger } from "../Site";
import "../landing.css";

export const metadata: Metadata = {
  title: "Public ledger — Polliny",
  description:
    "Polliny's reward vault, study budget and every USDC payout on Solana devnet, read live and linked to Solana Explorer.",
};

export default function LedgerPage() {
  return (
    <Suspense fallback={<LedgerBody ledger={null} status="loading" />}>
      <LiveLedger />
    </Suspense>
  );
}

async function LiveLedger() {
  await connection();
  const { ledger, status } = await readLedger();
  return <LedgerBody ledger={ledger} status={status} />;
}

function LedgerBody({ ledger, status }: { ledger: PublicLedger | null; status: LiveStatus }) {
  return (
    <LiveProvider initial={ledger} status={status}>
      <div className="pl">
        <SiteHeader />
        <main id="top">
          <LedgerView />
        </main>
        {/* The accounts are listed in full above, so the footer leaves them out. */}
        <SiteFooter accounts={false} />
      </div>
    </LiveProvider>
  );
}
