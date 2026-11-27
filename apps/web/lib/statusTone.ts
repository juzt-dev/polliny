/** On-chain states of a reward account in the escrow program. */
export type ChainStatus = "Locked" | "Released" | "Cancelled" | "Unfunded";

/** How an amount reads: locked money in pollen, released in plain ink, the rest muted. */
export const STATUS_TONE: Record<ChainStatus, "pollen-text" | "ink" | "muted"> = {
  Locked: "pollen-text",
  Released: "ink",
  Cancelled: "muted",
  Unfunded: "muted",
};

/** Utility class for an on-chain status; ink is the default text colour, so it adds no class. */
export function statusTone(status: ChainStatus): string {
  const tone = STATUS_TONE[status];
  return tone === "ink" ? "" : tone;
}
