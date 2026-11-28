import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { setCampaignVisibility } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/**
 * `PATCH /api/research/campaigns/:id/visibility { visibility }` → Campaign
 * (sponsor only). Switches a live study between "public" (listed on the
 * market) and "invite" (link only). Drafts choose at publish; closed studies
 * stay as they were.
 */
export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const { campaign } = owned;
    const visibility = (await readJsonObject(request))?.visibility;
    if (visibility !== "public" && visibility !== "invite") return jsonError(400, "invalid visibility");
    if (campaign.status === "closed") return jsonError(409, "study is closed");
    if (campaign.status === "draft") return jsonError(409, "publish the study first");

    const updated = await setCampaignVisibility(campaign.id, visibility);
    if (!updated) return jsonError(409, "study is closed");
    return Response.json(updated, { headers: noStore });
  } catch (err) {
    return internalError("research/visibility", err);
  }
}
