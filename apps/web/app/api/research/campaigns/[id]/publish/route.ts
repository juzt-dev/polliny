import { internalError, jsonError, readJsonObject } from "@/lib/http";
import type { StudyVisibility } from "@/lib/research/contract";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { fundingStatus } from "@/lib/research/settlement";
import { publishCampaign } from "@/lib/research/store";

/**
 * `POST /api/research/campaigns/:id/publish` opens the study once its whole
 * budget is reserved on chain with the draft's reward and participant count.
 * 402 otherwise. The optional body `{ visibility }` ("public" | "invite")
 * sets who can find it; without one the stored value stays.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    if (owned.campaign.status !== "draft") return jsonError(409, "already published");
    const body = (await readJsonObject(request)) ?? {};
    const requested = body.visibility;
    if (requested !== undefined && requested !== "public" && requested !== "invite") {
      return jsonError(400, "invalid visibility");
    }
    const visibility: StudyVisibility | undefined = requested;
    const funding = await fundingStatus(owned.campaign);
    if (!funding.ready) return jsonError(402, funding.problems.join(" "));
    const published = await publishCampaign(owned.campaign.id, visibility);
    if (!published) return jsonError(409, "already published");
    return Response.json(published, { headers: noStore });
  } catch (err) {
    return internalError("research/publish", err);
  }
}
