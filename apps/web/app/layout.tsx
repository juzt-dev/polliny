import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/components.css";

/**
 * PP Neue Montreal (Pangram Pangram), the Polliny design system face. The files are named by
 * their design-canvas asset ids. Static weights only: 450 renders Regular and 550 Medium
 * through the weight ranges below.
 */
const neue = localFont({
  variable: "--font-neue",
  display: "swap",
  src: [
    { path: "./fonts/0b9b6b3a2a85c78909f7d2f3b0e73793.otf", weight: "300", style: "normal" },
    { path: "./fonts/60bc62dda40675bccf0314674aee4d77.otf", weight: "400 499", style: "normal" },
    { path: "./fonts/673b5420004729823853f0c3df493a1a.otf", weight: "500 600", style: "normal" },
    { path: "./fonts/f94ea74c3671e0cc6cae6273aaebdf9f.otf", weight: "700", style: "normal" },
  ],
});

const code = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Polliny — on-chain customer research",
  description:
    "Don't just track wallets. Understand the people behind them: behavioral signals on Solana, AI voice interviews and USDC rewards in escrow.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${code.variable} ${neue.variable}`}>
      <body className="pl">{children}</body>
    </html>
  );
}
