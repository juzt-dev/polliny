import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireShopSession } from "@/lib/session";
import { MAX_BUYER_DISCOUNT_PCT } from "@/lib/shopRules";
import { setBuyerDiscount } from "@/lib/shopStore";

/**
 * `PATCH /api/shop/settings { buyerDiscountPct }` for the signed-in shop.
 * Applies to agent discount codes created afterwards; existing codes keep theirs.
 */
export async function PATCH(request: Request): Promise<Response> {
  const session = requireShopSession(request);
  if (session instanceof Response) return session;

  const body = await readJsonObject(request);
  const pct = body?.buyerDiscountPct;
  if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 0 || pct > MAX_BUYER_DISCOUNT_PCT) {
    return jsonError(400, `buyerDiscountPct must be a whole number from 0 to ${MAX_BUYER_DISCOUNT_PCT}`);
  }

  try {
    if (!(await setBuyerDiscount(session.authority, pct))) {
      return jsonError(404, "connect your Shopify store first");
    }
    return Response.json({ buyerDiscountPct: pct });
  } catch (err) {
    return internalError("shop/settings", err);
  }
}
