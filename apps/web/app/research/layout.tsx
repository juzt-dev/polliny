import type { Metadata } from "next";
import Link from "next/link";
import { ResearchShell } from "@/components/research/Shell";
import "./research.css";

export const metadata: Metadata = {
  title: "Polliny research console",
  description:
    "Detect a behavioral signal on Solana, let Claude design a study, fund USDC rewards in escrow and interview the people behind the wallets.",
};

export default function ResearchLayout({ children }: LayoutProps<"/research">) {
  return (
    <ResearchShell
      nav={
        <>
          <Link href="/research" className="t-nav">
            Studies
          </Link>
          <Link href="/docs" className="t-nav">
            Docs
          </Link>
        </>
      }
    >
      {children}
    </ResearchShell>
  );
}
