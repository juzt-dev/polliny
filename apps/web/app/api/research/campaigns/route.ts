import { fetchRewardVault, fetchStudy } from "@/lib/chain";
import { internalError } from "@/lib/http";
import type { StudiesList } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { listCampaigns, listStudyActivity } from "@/lib/research/store";
import { summarizeStudies } from "@/lib/research/studies";
import { requireSponsorSession } from "@/lib/session";

/**
 * `GET /api/research/campaigns` → StudiesList: the signed-in sponsor's studies, the numbers
 * for each row of the studies table, the vault's free balance (null if unreadable) and what
 * each draft's study account already holds.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  try {
    const campaigns = await listCampaigns(auth.sponsor);
    const ids = campaigns.map((c) => c.id);
    const drafts = campaigns.filter((c) => c.status === "draft");
    const [activity, chain] = await Promise.all([
      listStudyActivity(ids),
      // A draft's study account may already hold its budget (reserved before Publish). If any
      // read fails the vault reads as unknown rather than asking for a deposit twice.
      Promise.all([
        fetchRewardVault(auth.sponsor),
        Promise.all(drafts.map((c) => fetchStudy(auth.sponsor, c.id))),
      ]).catch(() => null),
    ]);
    const draftHeldUnits: Record<string, string> = {};
    chain?.[1].forEach((s, i) => {
      if (s && !s.closed) draftHeldUnits[drafts[i].id] = s.reservedUnits;
    });
    const body: StudiesList = {
      campaigns,
      stats: summarizeStudies(ids, activity.sessions, activity.rewards, Date.now()),
      // A vault not opened yet holds nothing; null means the chain could not be read.
      vaultFreeUnits: chain ? (chain[0]?.freeUnits ?? "0") : null,
      draftHeldUnits,
    };
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/campaigns", err);
  }
}
