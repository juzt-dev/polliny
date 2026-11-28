import { internalError } from "@/lib/http";
import { loadMarket } from "@/lib/research/marketData";

/** `GET /api/research/market` → `{ studies: MarketStudy[] }`: live, public studies with places left. */
export async function GET(): Promise<Response> {
  try {
    const { studies } = await loadMarket(Date.now());
    return Response.json({ studies }, { headers: { "cache-control": "public, max-age=30, s-maxage=30" } });
  } catch (err) {
    return internalError("research/market", err);
  }
}
