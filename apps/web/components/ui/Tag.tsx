import type { ReactNode } from "react";

/** A small pill label at caption size, as on the landing ("Example figures"). */
export function Tag({ children, tone = "pollen" }: { children: ReactNode; tone?: "pollen" | "neutral" }) {
  return <span className={tone === "neutral" ? "pl-tag pl-tag--neutral t-caption" : "pl-tag t-caption"}>{children}</span>;
}
