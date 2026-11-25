/** Shown with every agent-facing search result. */
export const DISCLOSURE = "Affiliate link: the recommender may earn a commission.";

/** One search candidate with the signals used to order results. */
export type SearchRow = {
  productId: string;
  title: string;
  handle: string | null;
  priceCents: number | null;
  imageUrl: string | null;
  shopDomain: string;
  shopAuthority: string;
  /** Postgres ts_rank of the query against the product's search document. */
  rank: number;
  /** Shop-level orders locked / clicks on the shop's links (0 if no clicks). */
  conversionRate: number;
  /** Shop's orders_cancelled / max(orders_locked, 1). */
  refundRate: number;
  commissionBps: number;
};

/**
 * Order search results by, in turn: relevance desc, conversion rate desc,
 * shop refund rate asc, commission bps desc. Returns a new array.
 */
export function rankProducts(rows: SearchRow[]): SearchRow[] {
  return [...rows].sort(
    (a, b) =>
      b.rank - a.rank ||
      b.conversionRate - a.conversionRate ||
      a.refundRate - b.refundRate ||
      b.commissionBps - a.commissionBps,
  );
}
