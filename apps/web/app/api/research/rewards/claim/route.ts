import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { ensureReview, reviewAllowsPayout } from "@/lib/research/review";
import { noStore } from "@/lib/research/routes";
import { ClaimError, claimReward } from "@/lib/research/settlement";
import { getCampaign, getReward, getSession } from "@/lib/research/store";

/**
 * `POST /api/research/rewards/claim { sessionId }` (Bearer) → RewardView.
 * Pays the published reward to the verified wallet once the session passed
 * the objective completion check and its relevance review (lib/research/review.ts).
 * The recipient and amount come from the server's records, never from the
 * request. 409 ClaimConflict for registration, a pending review or duplicate
 * claims, 403 when the sponsor rejected the interview, 402 when the vault is short.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const body = await readJsonObject(request);
    const session = await getSession(typeof body?.sessionId === "string" ? body.sessionId : "");
    if (!session || session.participant_id !== participant.id) return jsonError(404, "session not found");
    const passed = session.completion?.passed === true;
    // A rejected review also rejects the session; answer with the review so the participant sees why.
    if (!passed || (session.status !== "completed" && session.review?.status !== "rejected")) {
      return jsonError(403, "the interview has not passed the published completion criteria");
    }
    const campaign = await getCampaign(session.campaign_id);
    if (!campaign) return jsonError(404, "study not found");

    // A reward row means this wallet's allocation already started (or was paid before reviews
    // existed). Reviewing it now could reject a session whose on-chain allocation cannot be undone
    // and free its slot, so claimReward resumes it or reports the duplicate instead.
    const existing = await getReward(campaign.id, participant.wallet);
    const review = existing ? null : await ensureReview(session, campaign, participant.consent_version);
    if (review && !reviewAllowsPayout(review)) {
      const rejected = review.status === "rejected";
      return Response.json(
        {
          error: rejected
            ? "The study sponsor reviewed this interview and found it did not address the study."
            : "Your answers are being reviewed by a person at the study sponsor before the reward is paid.",
          code: rejected ? "review_rejected" : "under_review",
          review,
        },
        { status: rejected ? 403 : 409, headers: noStore },
      );
    }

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
