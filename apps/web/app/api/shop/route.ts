import { fetchWalletBalances } from "@/lib/chain";
import { internalError } from "@/lib/http";
import { requireShopSession } from "@/lib/session";
import { loadShopView } from "@/lib/shopView";
import type { DashboardView } from "@/lib/views";

/**
 * `GET /api/shop` → the signed-in shop's dashboard view: on-chain balances and
 * counters, Shopify connection (no secrets), all synced products, commissions,
 * and the wallet's own SOL / USDC.
 */
export async function GET(request: Request): Promise<Response> {
  const session = requireShopSession(request);
  if (session instanceof Response) return session;
  try {
    const [view, wallet] = await Promise.all([
      loadShopView(session.authority, { publicView: false }),
      fetchWalletBalances(session.authority).catch((err: unknown) => {
        console.error("[shop] could not read wallet balances", err);
        return null;
      }),
    ]);
    const body: DashboardView = { ...view, wallet };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return internalError("shop", err);
  }
}
