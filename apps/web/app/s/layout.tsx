import type { Metadata } from "next";
import { ResearchShell } from "@/components/research/Shell";
import "../research/research.css";
import "./participant.css";

export const metadata: Metadata = {
  title: "Polliny study · paid interview",
  description:
    "Share your experience in a short voice interview and receive a devnet USDC reward, verified on Solana.",
};

export default function StudyLayout({ children }: LayoutProps<"/s">) {
  return <ResearchShell>{children}</ResearchShell>;
}
