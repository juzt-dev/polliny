import "server-only";
import { jsonError } from "@/lib/http";
import type { Campaign } from "@/lib/research/contract";
import { getCampaign } from "@/lib/research/store";
import { requireShopSession } from "@/lib/session";

/**
 * Sponsors sign in with the same wallet-signature session as the shop
 * dashboard (POST /api/shop/session); the session authority is the sponsor.
 */
export function requireSponsor(request: Request): { sponsor: string } | Response {
  const s = requireShopSession(request);
  return s instanceof Response ? s : { sponsor: s.authority };
}

/** The campaign when it belongs to the signed-in sponsor; 401/404 otherwise. */
export async function requireOwnedCampaign(
  request: Request,
  id: string,
): Promise<{ sponsor: string; campaign: Campaign } | Response> {
  const auth = requireSponsor(request);
  if (auth instanceof Response) return auth;
  const campaign = await getCampaign(id);
  if (!campaign || campaign.sponsorWallet !== auth.sponsor) return jsonError(404, "study not found");
  return { sponsor: auth.sponsor, campaign };
}

export const noStore = { "cache-control": "no-store" };
