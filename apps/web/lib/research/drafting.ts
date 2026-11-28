import { toUnits } from "@polliny/chain";
import type { StudyProposal } from "@/lib/research/ai";
import type { CohortMetrics } from "@/lib/research/contract";
import { grossForPayout } from "@/lib/research/fees";
import type { CampaignInsert } from "@/lib/research/store";

/**
 * The stored fields of a study drafted from a proposal: the same for a new draft and a
 * redraft. The server, not the model, fixes the funding amounts and the reachable minimum.
 */
export function draftFields(
  metrics: CohortMetrics,
  proposal: StudyProposal,
  raw: unknown,
  feeBps: number,
): Omit<CampaignInsert, "sponsor_wallet" | "snapshot_id"> {
  const reward = toUnits(String(proposal.rewardUsd));
  return {
    title: proposal.title,
    objective: proposal.objective,
    rationale: proposal.rationale,
    eligibility: {
      programIds: metrics.programIds,
      programLabel: metrics.programLabel,
      network: metrics.network,
      // Reachable only within the scan window (one interaction per scanned transaction).
      minInteractions: Math.min(proposal.minInteractions, metrics.scanLimitPerWallet),
      minInactiveDays: proposal.minInactiveDays,
      scanLimit: metrics.scanLimitPerWallet,
    },
    interview_guide: proposal.interviewGuide,
    completion: proposal.completion,
    reward_units: reward.toString(),
    max_participants: proposal.maxParticipants,
    fee_bps: feeBps,
    gross_units_per_reward: grossForPayout(reward, feeBps).toString(),
    proposal_raw: raw,
  };
}
