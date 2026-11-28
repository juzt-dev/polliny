import { fetchStudy } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { proposeStudy } from "@/lib/research/ai";
import { draftFields } from "@/lib/research/drafting";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { readFeeBps } from "@/lib/research/settlement";
import { getSnapshot, updateDraft } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/**
 * `POST /api/research/campaigns/:id/redraft` → Campaign: a fresh proposal from the same
 * analysis replaces every field of the draft. Refused once the budget is reserved on chain,
 * because the reward and places are fixed from then on.
 */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const { campaign } = owned;
    if (campaign.status !== "draft") return jsonError(409, "only drafts can be redrafted");
    const snapshot = campaign.snapshotId ? await getSnapshot(campaign.snapshotId) : null;
    if (!snapshot) return jsonError(409, "this draft has no analysis to redraft from");
    if (await fetchStudy(campaign.sponsorWallet, campaign.id)) {
      return jsonError(409, "the study budget is already reserved on chain; edit the draft instead");
    }
    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn("[research/redraft] ANTHROPIC_API_KEY is not set");
      return jsonError(503, "study drafting is not configured");
    }

    const [{ proposal, raw }, feeBps] = await Promise.all([proposeStudy(snapshot.metrics), readFeeBps()]);
    const updated = await updateDraft(campaign.id, draftFields(snapshot.metrics, proposal, raw, feeBps));
    if (!updated) return jsonError(409, "only drafts can be redrafted");
    return Response.json(updated, { headers: noStore });
  } catch (err) {
    return internalError("research/redraft", err);
  }
}
