import type { Metadata } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Public_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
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

const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["wdth"],
});

const body = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

const code = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Polliny",
  description:
    "Shopify shops pay AI agents USDC commissions, locked and released by a Solana program.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${code.variable} ${neue.variable}`}>
      <body>{children}</body>
    </html>
  );
}
