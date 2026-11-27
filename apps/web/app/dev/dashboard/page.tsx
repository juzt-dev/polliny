import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { type ComponentType, Suspense } from "react";
import BudgetPage from "@/app/dashboard/budget/page";
import CommissionsPage from "@/app/dashboard/commissions/page";
import ConnectPage from "@/app/dashboard/connect/page";
import { DashboardFrame } from "@/app/dashboard/DashboardFrame";
import OverviewPage from "@/app/dashboard/page";
import ProductsPage from "@/app/dashboard/products/page";
import { dashboardFixture } from "@/lib/client/fixtures";
import { ShopFixtureProvider } from "@/lib/client/shop";
import { WalletFixtureProvider } from "@/lib/client/wallet";

export const metadata: Metadata = {
  title: "Dashboard preview (development)",
  robots: { index: false },
};

const PAGES: Record<string, { href: string; Page: ComponentType }> = {
  overview: { href: "/dashboard", Page: OverviewPage },
  connect: { href: "/dashboard/connect", Page: ConnectPage },
  products: { href: "/dashboard/products", Page: ProductsPage },
  budget: { href: "/dashboard/budget", Page: BudgetPage },
  commissions: { href: "/dashboard/commissions", Page: CommissionsPage },
};

/**
 * Development-only preview of the signed-in dashboard on fixture data, so every page can be
 * checked without a wallet, devnet or the database:
 * /dev/dashboard?page=overview|connect|products|budget|commissions&state=full|new
 * Production builds answer 404.
 */
export default function DevDashboardPage({ searchParams }: PageProps<"/dev/dashboard">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense
      fallback={
        <div className="pl pl-app">
          <p className="pl-wrap t-body muted">Loading the preview…</p>
        </div>
      }
    >
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}

type SearchParams = PageProps<"/dev/dashboard">["searchParams"];

async function Preview({ searchParams }: { searchParams: SearchParams }) {
  const { href, Page, view } = await loadPreview(searchParams);
  return (
    <WalletFixtureProvider address={view.authority}>
      <ShopFixtureProvider view={view}>
        <DashboardFrame active={href}>
          <Page />
        </DashboardFrame>
      </ShopFixtureProvider>
    </WalletFixtureProvider>
  );
}

/** The requested page and fixture, with timestamps relative to this request. */
async function loadPreview(searchParams: SearchParams) {
  await connection();
  const params = await searchParams;
  const pageKey = typeof params.page === "string" && Object.hasOwn(PAGES, params.page) ? params.page : "overview";
  const state = params.state === "new" ? "new" : "full";
  return { ...PAGES[pageKey], view: dashboardFixture(state, Date.now()) };
}
