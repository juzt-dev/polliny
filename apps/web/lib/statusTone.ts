import type { RewardState } from "@/lib/escrow";

/** How an amount reads: allocated money in pollen, paid in plain ink, the rest muted. */
export const STATUS_TONE: Record<RewardState, "pollen-text" | "ink" | "muted"> = {
  allocated: "pollen-text",
  paid: "ink",
  cancelled: "muted",
  unfunded: "muted",
};

/** Utility class for a reward state; ink is the default text colour, so it adds no class. */
export function statusTone(state: RewardState): string {
  const tone = STATUS_TONE[state];
  return tone === "ink" ? "" : tone;
}
