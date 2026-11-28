import { internalError, jsonError } from "@/lib/http";
import type { Snapshot } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { getSnapshot, isUuid } from "@/lib/research/store";
import { requireSponsorSession } from "@/lib/session";

type Params = { params: Promise<{ id: string }> };

/** `GET /api/research/snapshots/:id` → Snapshot, for the sponsor who ran the analysis only. */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "analysis not found");
  try {
    const found = await getSnapshot(id);
    if (!found || found.sponsorWallet !== auth.sponsor) return jsonError(404, "analysis not found");
    const snapshot: Snapshot = { id: found.id, metrics: found.metrics, wallets: found.wallets };
    return Response.json(snapshot, { headers: noStore });
  } catch (err) {
    return internalError("research/snapshot", err);
  }
}
