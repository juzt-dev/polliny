import { searchProducts } from "@/lib/agentStore";
import { getShopStats } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { DISCLOSURE, type SearchRow, anyWordQuery, rankProducts } from "@/lib/ranking";
import { centsFromUsd, usdFromCents } from "@/lib/usd";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
/** Rows fetched from SQL per requested result, before the on-chain filters. */
const OVERFETCH = 3;
const MAX_SQL_ROWS = 100;

type Filters = {
  q: string;
  maxPriceCents: number | null;
  minCommissionBps: number | null;
  maxRefundRate: number | null;
  limit: number;
};

function parseFilters(params: URLSearchParams): Filters | string {
  const get = (name: string) => {
    const value = params.get(name)?.trim();
    return value ? value : null;
  };
  const intParam = (name: string) => {
    const raw = get(name);
    return raw === null ? null : /^\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  };

  const maxPrice = get("maxPrice");
  const maxPriceCents = maxPrice === null ? null : centsFromUsd(maxPrice);
  if (maxPrice !== null && maxPriceCents === null) {
    return "maxPrice must be a USD amount like 25 or 25.50";
  }

  const minCommissionBps = intParam("minCommissionBps");
  if (Number.isNaN(minCommissionBps) || (minCommissionBps ?? 0) > 10_000) {
    return "minCommissionBps must be an integer in 0..10000";
  }

  const rawRefund = get("maxRefundRate");
  const maxRefundRate = rawRefund === null ? null : Number(rawRefund);
  if (maxRefundRate !== null && !(Number.isFinite(maxRefundRate) && maxRefundRate >= 0)) {
    return "maxRefundRate must be a number >= 0";
  }

  const limit = intParam("limit");
  if (Number.isNaN(limit) || limit === 0) return "limit must be a positive integer";

  return {
    q: get("q") ?? "",
    maxPriceCents,
    minCommissionBps,
    maxRefundRate,
    limit: Math.min(limit ?? DEFAULT_LIMIT, MAX_LIMIT),
  };
}

/**
 * `GET /api/products/search?q=&maxPrice=&minCommissionBps=&maxRefundRate=&limit=`.
 * Text and price filter in SQL; commission and refund rate come from the
 * shop's on-chain account (shops without one are left out).
 */
export async function GET(request: Request): Promise<Response> {
  const filters = parseFilters(new URL(request.url).searchParams);
  if (typeof filters === "string") return jsonError(400, filters);

  try {
    const sqlQuery = {
      maxPriceCents: filters.maxPriceCents,
      limit: Math.min(filters.limit * OVERFETCH, MAX_SQL_ROWS),
    };
    let rows = await searchProducts({ q: filters.q, ...sqlQuery });
    // Agents often send a sentence ("gift for a friend who loves cats"); every
    // word rarely matches one product, so retry with any word matching.
    const anyWord = rows.length === 0 ? anyWordQuery(filters.q) : null;
    if (anyWord) rows = await searchProducts({ q: anyWord, ...sqlQuery });

    const authorities = [...new Set(rows.map((r) => r.shop_authority))];
    const stats = new Map(
      await Promise.all(
        authorities.map(async (a) => [a, await getShopStats(a)] as const),
      ),
    );

    const candidates: SearchRow[] = [];
    for (const row of rows) {
      const shop = stats.get(row.shop_authority);
      if (!shop) continue;
      if (filters.minCommissionBps !== null && shop.commissionBps < filters.minCommissionBps) {
        continue;
      }
      if (filters.maxRefundRate !== null && shop.refundRate > filters.maxRefundRate) continue;
      candidates.push({
        productId: row.product_id,
        title: row.title,
        handle: row.handle,
        priceCents: row.price_cents,
        imageUrl: row.image_url,
        shopDomain: row.shop_domain,
        shopAuthority: row.shop_authority,
        rank: row.rank,
        conversionRate: row.shop_clicks > 0 ? shop.ordersLocked / row.shop_clicks : 0,
        refundRate: shop.refundRate,
        commissionBps: shop.commissionBps,
      });
    }

    const results = rankProducts(candidates)
      .slice(0, filters.limit)
      .map((r) => ({
        productId: r.productId,
        title: r.title,
        priceUsd: r.priceCents === null ? null : usdFromCents(r.priceCents),
        imageUrl: r.imageUrl,
        shop: r.shopDomain,
        commissionPct: r.commissionBps / 100,
        shopRefundRate: Math.round(r.refundRate * 10_000) / 10_000,
        disclosure: DISCLOSURE,
      }));
    return Response.json({ results });
  } catch (err) {
    return internalError("products/search", err);
  }
}
