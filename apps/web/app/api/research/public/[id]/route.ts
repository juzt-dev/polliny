import { internalError, jsonError } from "@/lib/http";
import { CONSENT_TEXT, CONSENT_VERSION, type PublicCampaign } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { getCampaign, listCampaignSessions } from "@/lib/research/store";

/** `GET /api/research/public/:id` → PublicCampaign for the participant portal (drafts are hidden). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const campaign = await getCampaign((await params).id);
    if (!campaign || campaign.status === "draft") return jsonError(404, "study not found");
    const now = Date.now();
    const taken = (await listCampaignSessions(campaign.id)).filter(
      (s) =>
        s.status === "completed" ||
        ((s.status === "reserved" || s.status === "in_progress") && new Date(s.expires_at).getTime() > now),
    ).length;
    const body: PublicCampaign = {
      id: campaign.id,
      status: campaign.status,
      title: campaign.title,
      objective: campaign.objective,
      eligibility: campaign.eligibility,
      completion: campaign.completion,
      rewardUnits: campaign.rewardUnits,
      slotsLeft: Math.max(0, campaign.maxParticipants - taken),
      maxParticipants: campaign.maxParticipants,
      rewardsNetwork: "devnet",
      consentVersion: CONSENT_VERSION,
      consentText: CONSENT_TEXT,
    };
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/public", err);
  }
}
