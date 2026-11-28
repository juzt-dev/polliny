import type { Metadata } from "next";
import { ConsoleShell } from "@/components/console/ConsoleShell";
import "./console.css";

/** Every console page waits for the sponsor session in the browser, so none can render on navigation without it. */
export const instant = false;

export const metadata: Metadata = {
  title: "Polliny research console",
  description:
    "Detect a behavioral signal on Solana, let Polliny draft a study, fund USDC rewards in escrow and interview the people behind the wallets.",
};

export default function ResearchLayout({ children }: LayoutProps<"/research">) {
  return <ConsoleShell>{children}</ConsoleShell>;
}
