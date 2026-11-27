import type { ReactNode } from "react";

/** A small pill label at caption size, as on the landing ("Example figures"). `className` adds a utility class (e.g. a status tone). */
export function Tag({
  children,
  tone = "pollen",
  className,
}: {
  children: ReactNode;
  tone?: "pollen" | "neutral";
  className?: string;
}) {
  const base = tone === "neutral" ? "pl-tag pl-tag--neutral t-caption" : "pl-tag t-caption";
  return <span className={className ? `${base} ${className}` : base}>{children}</span>;
}
