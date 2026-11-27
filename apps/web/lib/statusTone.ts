import type { CommissionStatusName } from "@/lib/views";

/** How a commission's amount reads: locked money in pollen, released in plain ink, the rest muted. */
export const STATUS_TONE: Record<CommissionStatusName, "pollen-text" | "ink" | "muted"> = {
  Locked: "pollen-text",
  Released: "ink",
  Cancelled: "muted",
  Unfunded: "muted",
};

/** Utility class for a commission status; ink is the default text colour, so it adds no class. */
export function statusTone(status: CommissionStatusName): string {
  const tone = STATUS_TONE[status];
  return tone === "ink" ? "" : tone;
}
