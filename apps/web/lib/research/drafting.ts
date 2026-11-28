import { toUnits } from "@polliny/chain";
import type { StudyProposal } from "@/lib/research/ai";
import type { CohortMetrics } from "@/lib/research/contract";
import { grossForPayout } from "@/lib/research/fees";
import type { CampaignInsert } from "@/lib/research/store";

/** Proposal fields that do not affect an on-chain reservation. */
export function draftContentFields(
  metrics: CohortMetrics,
  proposal: StudyProposal,
  raw: unknown,
) {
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
    proposal_raw: raw,
  };
}

export function draftFields(
  metrics: CohortMetrics,
  proposal: StudyProposal,
  raw: unknown,
  feeBps: number,
): Omit<CampaignInsert, "sponsor_wallet" | "snapshot_id"> {
  const reward = toUnits(String(proposal.rewardUsd));
  return {
    ...draftContentFields(metrics, proposal, raw),
    reward_units: reward.toString(),
    max_participants: proposal.maxParticipants,
    fee_bps: feeBps,
    gross_units_per_reward: grossForPayout(reward, feeBps).toString(),
  };
}
