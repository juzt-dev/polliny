import { internalError, jsonError, readJsonObject } from "@/lib/http";
import type { RelevanceReview } from "@/lib/research/contract";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import {
  clearInsights,
  decideReview,
  getInsights,
  getParticipant,
  getReward,
  getSession,
} from "@/lib/research/store";

type Params = { params: Promise<{ id: string; sessionId: string }> };

/**
 * `POST /api/research/campaigns/:id/sessions/:sessionId/review { decision: "approve" | "reject" }`
 * (sponsor) → RelevanceReview. Decides an interview the relevance check
 * flagged. Approving lets the participant claim; rejecting rejects the session
 * and frees its slot. A review that is not flagged cannot change.
 */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  try {
    const { id, sessionId } = await params;
    const owned = await requireOwnedCampaign(request, id);
    if (owned instanceof Response) return owned;
    const body = await readJsonObject(request);
    const decision = body?.decision;
    if (decision !== "approve" && decision !== "reject") return jsonError(400, 'decision must be "approve" or "reject"');

    const session = await getSession(sessionId);
    if (!session || session.campaign_id !== owned.campaign.id) return jsonError(404, "interview not found");
    if (session.review?.status !== "flagged") return jsonError(409, "this interview is not waiting for review");
    if (decision === "reject") {
      // A started allocation cannot be undone on chain; rejecting would free a slot the budget no longer covers.
      const participant = await getParticipant(session.participant_id);
      if (participant && (await getReward(owned.campaign.id, participant.wallet))) {
        return jsonError(409, "this interview's reward is already allocated on chain and cannot be rejected");
      }
    }

    const review: RelevanceReview = {
      ...session.review,
      status: decision === "approve" ? "approved" : "rejected",
      reviewedAt: new Date().toISOString(),
    };
    const updated = await decideReview(session.id, review);
    if (!updated?.review) return jsonError(409, "this interview is not waiting for review");
    if (review.status === "rejected") {
      // Findings generated before this interview was checked may quote it; drop them so the
      // sponsor regenerates from the interviews that still count.
      const insights = await getInsights(owned.campaign.id);
      if (insights && insights.generatedAt < review.checkedAt) await clearInsights(owned.campaign.id);
    }
    return Response.json(updated.review, { headers: noStore });
  } catch (err) {
    return internalError("research/review", err);
  }
}
