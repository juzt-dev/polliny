import { fetchRewardVault } from "@/lib/chain";
import { internalError } from "@/lib/http";
import type { StudiesList } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { listCampaigns, listStudyActivity } from "@/lib/research/store";
import { summarizeStudies } from "@/lib/research/studies";
import { requireSponsorSession } from "@/lib/session";

/**
 * `GET /api/research/campaigns` → StudiesList: the signed-in sponsor's studies, the numbers
 * for each row of the studies table, and the vault's free balance (null if unreadable).
 */
export async function GET(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  try {
    const campaigns = await listCampaigns(auth.sponsor);
    const ids = campaigns.map((c) => c.id);
    const [activity, vault] = await Promise.all([
      listStudyActivity(ids),
      fetchRewardVault(auth.sponsor).catch(() => null),
    ]);
    const body: StudiesList = {
      campaigns,
      stats: summarizeStudies(ids, activity.sessions, activity.rewards, Date.now()),
      vaultFreeUnits: vault?.freeUnits ?? null,
    };
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/campaigns", err);
  }
}
