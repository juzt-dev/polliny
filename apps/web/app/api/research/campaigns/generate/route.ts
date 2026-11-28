import { toUnits } from "@polliny/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { proposeStudy } from "@/lib/research/ai";
import { readFeeBps } from "@/lib/research/settlement";
import { grossForPayout } from "@/lib/research/rewards";
import { noStore } from "@/lib/research/routes";
import { requireSponsorSession } from "@/lib/session";
import { getSnapshot, insertCampaign, isUuid } from "@/lib/research/store";

/**
 * `POST /api/research/campaigns/generate { snapshotId }` → draft Campaign.
 * Claude proposes the study from the snapshot's metrics only; the server
 * clamps every number and computes the funding amounts itself.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  const snapshotId = typeof body?.snapshotId === "string" ? body.snapshotId : "";
  if (!isUuid(snapshotId)) return jsonError(400, "snapshotId is required");

  try {
    const snapshot = await getSnapshot(snapshotId);
    if (!snapshot || snapshot.sponsorWallet !== auth.sponsor) return jsonError(404, "snapshot not found");
    if (!process.env.ANTHROPIC_API_KEY) return jsonError(503, "Claude is not configured (ANTHROPIC_API_KEY)");

    const [{ proposal, raw }, feeBps] = await Promise.all([proposeStudy(snapshot.metrics), readFeeBps()]);
    const reward = toUnits(String(proposal.rewardUsd));
    const campaign = await insertCampaign({
      sponsor_wallet: auth.sponsor,
      snapshot_id: snapshot.id,
      title: proposal.title,
      objective: proposal.objective,
      rationale: proposal.rationale,
      eligibility: {
        programIds: snapshot.metrics.programIds,
        programLabel: snapshot.metrics.programLabel,
        network: snapshot.metrics.network,
        // Reachable only within the scan window (one interaction per scanned transaction).
        minInteractions: Math.min(proposal.minInteractions, snapshot.metrics.scanLimitPerWallet),
        minInactiveDays: proposal.minInactiveDays,
        scanLimit: snapshot.metrics.scanLimitPerWallet,
      },
      interview_guide: proposal.interviewGuide,
      completion: proposal.completion,
      reward_units: reward.toString(),
      max_participants: proposal.maxParticipants,
      fee_bps: feeBps,
      gross_units_per_reward: grossForPayout(reward, feeBps).toString(),
      proposal_raw: raw,
    });
    return Response.json(campaign, { headers: noStore });
  } catch (err) {
    return internalError("research/generate", err);
  }
}
