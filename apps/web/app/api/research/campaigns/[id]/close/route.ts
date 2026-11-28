import { fetchStudy } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import type { Campaign } from "@/lib/research/contract";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { setCampaignStatus } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/**
 * `POST /api/research/campaigns/:id/close` → Campaign (sponsor only).
 * The sponsor closes the study on chain with their own wallet first; this
 * marks it closed here only once the study account says so, so the invite
 * link stops working. Calling it again on a closed study is a no-op.
 */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const { campaign } = owned;
    if (campaign.status === "closed") return Response.json(campaign, { headers: noStore });
    if (campaign.status !== "live") return jsonError(409, "only a published study can be closed");

    const study = await fetchStudy(campaign.sponsorWallet, campaign.id);
    if (!study) return jsonError(409, "the study has no budget on chain");
    if (!study.closed) return jsonError(409, "close the study on chain first");

    await setCampaignStatus(campaign.id, "closed");
    const closed: Campaign = { ...campaign, status: "closed" };
    return Response.json(closed, { headers: noStore });
  } catch (err) {
    return internalError("research/close", err);
  }
}
