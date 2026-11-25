import type { Metadata } from "next";
import Link from "next/link";
import { Brand, Footer } from "@/components/Brand";
import { DashboardShell } from "./DashboardShell";

export const metadata: Metadata = {
  title: "Polliny shop dashboard",
  description: "Connect a Shopify store, fund the commission vault and watch agent sales settle on Solana.",
};

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Brand />
          <nav className="topbar-links" aria-label="Site">
            <span className="devnet-tag">Solana devnet</span>
            <Link href="/demo">Live demo shop</Link>
          </nav>
        </div>
      </header>
      <DashboardShell>{children}</DashboardShell>
      <Footer />
    </>
  );
}
