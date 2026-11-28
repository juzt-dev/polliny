import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { proposeStudy } from "@/lib/research/ai";
import { draftFields } from "@/lib/research/drafting";
import { readFeeBps } from "@/lib/research/settlement";
import { noStore } from "@/lib/research/routes";
import { requireSponsorSession } from "@/lib/session";
import { getSnapshot, insertCampaign, isUuid } from "@/lib/research/store";

/**
 * `POST /api/research/campaigns/generate { snapshotId }` → draft Campaign.
 * Claude proposes the study from the snapshot's metrics only; the server
 * clamps every number and computes the funding amounts itself.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  const snapshotId = typeof body?.snapshotId === "string" ? body.snapshotId : "";
  if (!isUuid(snapshotId)) return jsonError(400, "snapshotId is required");

  try {
    const snapshot = await getSnapshot(snapshotId);
    if (!snapshot || snapshot.sponsorWallet !== auth.sponsor) return jsonError(404, "snapshot not found");
    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn("[research/generate] ANTHROPIC_API_KEY is not set");
      return jsonError(503, "study drafting is not configured");
    }

    const [{ proposal, raw }, feeBps] = await Promise.all([proposeStudy(snapshot.metrics), readFeeBps()]);
    const campaign = await insertCampaign({
      sponsor_wallet: auth.sponsor,
      snapshot_id: snapshot.id,
      visibility: "public",
      ...draftFields(snapshot.metrics, proposal, raw, feeBps),
    });
    return Response.json(campaign, { headers: noStore });
  } catch (err) {
    return internalError("research/generate", err);
  }
}
