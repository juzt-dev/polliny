import { internalError } from "@/lib/http";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { fundingStatus } from "@/lib/research/settlement";

/** `GET /api/research/campaigns/:id/funding` → FundingStatus of the sponsor's devnet vault. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    return Response.json(await fundingStatus(owned.campaign), { headers: noStore });
  } catch (err) {
    return internalError("research/funding", err);
  }
}
