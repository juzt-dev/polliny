import { fetchStudy } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { proposeStudy } from "@/lib/research/ai";
import { draftContentFields } from "@/lib/research/drafting";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { getSnapshot, updateDraft } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/**
 * `POST /api/research/campaigns/:id/redraft` → Campaign: a fresh proposal from the same
 * analysis replaces the draft content without changing its funding terms, even if a
 * reservation lands while the proposal is being generated.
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

    const { proposal, raw } = await proposeStudy(snapshot.metrics);
    const updated = await updateDraft(campaign.id, draftContentFields(snapshot.metrics, proposal, raw));
    if (!updated) return jsonError(409, "only drafts can be redrafted");
    return Response.json(updated, { headers: noStore });
  } catch (err) {
    return internalError("research/redraft", err);
  }
}
