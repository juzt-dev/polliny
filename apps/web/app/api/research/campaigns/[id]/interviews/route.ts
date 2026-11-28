import { internalError } from "@/lib/http";
import type { InterviewsList } from "@/lib/research/contract";
import { toInterviewRecords } from "@/lib/research/interviews";
import { consentCoversReview } from "@/lib/research/review";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { listCampaignParticipants, listCampaignSessions, listRewards } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/** `GET /api/research/campaigns/:id/interviews` → InterviewsList (sponsor only). */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const id = owned.campaign.id;
    const [sessions, participants, rewards] = await Promise.all([
      listCampaignSessions(id),
      listCampaignParticipants(id),
      listRewards(id),
    ]);
    const canShareForReview = new Set(participants.filter((p) => consentCoversReview(p.consent_version)).map((p) => p.id));
    const sponsorSessions = sessions.map((session) =>
      session.review?.status === "flagged" && canShareForReview.has(session.participant_id)
        ? session
        : { ...session, transcript: null },
    );
    const body: InterviewsList = {
      interviews: toInterviewRecords(sponsorSessions, participants, rewards, Date.now()),
      people: { signedIn: participants.length, qualified: participants.filter((p) => p.eligible).length },
    };
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/interviews", err);
  }
}
