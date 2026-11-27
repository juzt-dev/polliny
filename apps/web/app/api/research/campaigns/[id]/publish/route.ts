import { internalError, jsonError } from "@/lib/http";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { fundingStatus } from "@/lib/research/settlement";
import { publishCampaign } from "@/lib/research/store";

/**
 * `POST /api/research/campaigns/:id/publish` opens the study once the
 * sponsor's on-chain vault (hold 0) has enough free USDC for every slot of
 * every live study of this sponsor plus this one. 402 otherwise.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    if (owned.campaign.status !== "draft") return jsonError(409, "already published");
    const funding = await fundingStatus(owned.campaign);
    if (!funding.ready) return jsonError(402, funding.problems.join(" "));
    const published = await publishCampaign(owned.campaign.id);
    if (!published) return jsonError(409, "already published");
    return Response.json(published, { headers: noStore });
  } catch (err) {
    return internalError("research/publish", err);
  }
}
