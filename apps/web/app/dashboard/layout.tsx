import type { Metadata } from "next";
import { DashboardShell } from "./DashboardShell";
import "./dashboard.css";

export const metadata: Metadata = {
  title: "Polliny shop dashboard",
  description: "Connect a Shopify store, fund the commission vault and watch agent sales settle on Solana.",
};

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <DashboardShell>{children}</DashboardShell>;
}
