import { internalError } from "@/lib/http";
import { noStore, requireSponsor } from "@/lib/research/routes";
import { listCampaigns } from "@/lib/research/store";

/** `GET /api/research/campaigns` → `{ campaigns }` of the signed-in sponsor. */
export async function GET(request: Request): Promise<Response> {
  const auth = requireSponsor(request);
  if (auth instanceof Response) return auth;
  try {
    return Response.json({ campaigns: await listCampaigns(auth.sponsor) }, { headers: noStore });
  } catch (err) {
    return internalError("research/campaigns", err);
  }
}
