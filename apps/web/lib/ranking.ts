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

/** Words kept in the any-word fallback query. */
const MAX_FALLBACK_WORDS = 8;

/**
 * The fallback for a query whose every-word search found nothing: its words
 * joined with `or`, the operator `websearch_to_tsquery` turns into `|`, so a
 * product matching any one word is found (still ordered by ts_rank). Only
 * letters and digits survive, so no other websearch syntax (quotes, `-`) gets
 * through. Null when fewer than two words remain (nothing to relax).
 */
export function anyWordQuery(q: string): string | null {
  const words = [
    ...new Set((q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w !== "or")),
  ].slice(0, MAX_FALLBACK_WORDS);
  return words.length < 2 ? null : words.join(" or ");
}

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
