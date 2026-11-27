import type { ReactNode } from "react";

export function Tag({ children, tone = "pollen" }: { children: ReactNode; tone?: "pollen" | "neutral" }) {
  return <span className={tone === "neutral" ? "pl-tag pl-tag--neutral" : "pl-tag"}>{children}</span>;
}
