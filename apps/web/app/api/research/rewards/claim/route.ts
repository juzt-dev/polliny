import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { noStore } from "@/lib/research/routes";
import { ClaimError, claimReward } from "@/lib/research/settlement";
import { getCampaign, getSession } from "@/lib/research/store";

/**
 * `POST /api/research/rewards/claim { sessionId }` (Bearer) → RewardView.
 * Pays the published reward to the verified wallet once the session passed
 * the objective completion check. The recipient and amount come from the
 * server's records, never from the request. 409 ClaimConflict for
 * registration or duplicate claims, 402 when the vault is short.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const body = await readJsonObject(request);
    const session = await getSession(typeof body?.sessionId === "string" ? body.sessionId : "");
    if (!session || session.participant_id !== participant.id) return jsonError(404, "session not found");
    if (session.status !== "completed" || !session.completion?.passed) {
      return jsonError(403, "the interview has not passed the published completion criteria");
    }
    const campaign = await getCampaign(session.campaign_id);
    if (!campaign) return jsonError(404, "study not found");

    try {
      const reward = await claimReward(campaign, participant.wallet, session.id);
      return Response.json(reward, { headers: noStore });
    } catch (err) {
      if (!(err instanceof ClaimError)) throw err;
      return Response.json(
        { error: err.message, code: err.code, ...(err.reward ? { reward: err.reward } : {}) },
        { status: err.status, headers: noStore },
      );
    }
  } catch (err) {
    return internalError("research/claim", err);
  }
}
