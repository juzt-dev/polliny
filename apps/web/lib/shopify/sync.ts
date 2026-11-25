import "server-only";
import { getDb } from "@/lib/db";
import type { Database } from "@/lib/database.types";
import {
  enrichProduct,
  enrichmentEnabled,
  mergeTags,
  unionTags,
} from "@/lib/enrich";
import { shopifyGraphql } from "./client";

const ENRICH_CONCURRENCY = 3;

type ExistingProduct = {
  shopify_product_id: string;
  title: string;
  description: string | null;
  ai_summary: string | null;
  tags: string[] | null;
};

/** Run `fn` over items with at most `limit` in flight. `fn` must not throw. */
async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
}

type ProductInsert = Database["public"]["Tables"]["products"]["Insert"];

export type ShopifyProductNode = {
  id: string;
  handle: string;
  title: string;
  description?: string | null;
  tags?: string[] | null;
  featuredImage?: { url: string } | null;
  images?: { nodes: { url: string }[] } | null;
  variants?: { nodes: { price: string }[] } | null;
};

/** "19.99" -> 1999 by parsing the decimal string (no float math). Extra decimals are truncated. */
export function priceToCents(price: string | null | undefined): number | null {
  if (!price) return null;
  const m = /^(\d+)(?:\.(\d*))?$/.exec(price.trim());
  if (!m) return null;
  const frac = (m[2] ?? "").padEnd(2, "0").slice(0, 2);
  return Number(m[1]) * 100 + Number(frac);
}

/**
 * Map a Shopify product node to a `products` row. Deliberately omits `active`
 * and `ai_summary` so upserts never clobber shop opt-in or AI enrichment.
 */
export function mapProduct(
  shopId: string,
  node: ShopifyProductNode,
): Omit<ProductInsert, "active" | "ai_summary"> {
  return {
    shop_id: shopId,
    shopify_product_id: node.id,
    handle: node.handle,
    title: node.title,
    description: node.description ?? null,
    price_cents: priceToCents(node.variants?.nodes[0]?.price),
    image_url: node.featuredImage?.url ?? node.images?.nodes[0]?.url ?? null,
    tags: node.tags ?? [],
  };
}

const PRODUCTS_QUERY = `
  query Products($cursor: String) {
    products(first: 100, after: $cursor, query: "status:active") {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        handle
        title
        description
        tags
        featuredImage { url }
        images(first: 1) { nodes { url } }
        variants(first: 1) { nodes { price } }
      }
    }
  }
`;

type ProductsPage = {
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: ShopifyProductNode[];
  };
};

/** Load a shop row's Shopify credentials or throw. */
export async function getShopCredentials(shopId: string) {
  const { data, error } = await getDb()
    .from("shops")
    .select("id, shop_domain, shopify_token, buyer_discount_pct")
    .eq("id", shopId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load shop ${shopId}: ${error.message}`);
  if (!data) throw new Error(`Shop ${shopId} not found`);
  if (!data.shopify_token) {
    throw new Error(`Shop ${shopId} has no Shopify access token`);
  }
  return { ...data, shopify_token: data.shopify_token };
}

/**
 * Upsert all ACTIVE Shopify products for a shop on (shop_id, shopify_product_id).
 * Existing `active` / `ai_summary` values are preserved. Returns rows upserted.
 */
export async function syncProducts(shopId: string): Promise<number> {
  const shop = await getShopCredentials(shopId);
  const db = getDb();
  let cursor: string | null = null;
  let count = 0;

  for (;;) {
    const page: ProductsPage = await shopifyGraphql<ProductsPage>(
      shop.shop_domain,
      shop.shopify_token,
      PRODUCTS_QUERY,
      { cursor },
    );
    const rows = page.products.nodes.map((n) => mapProduct(shopId, n));
    if (rows.length > 0) {
      const { data: existingRows, error: existingError } = await db
        .from("products")
        .select("shopify_product_id, title, description, ai_summary, tags")
        .eq("shop_id", shopId)
        .in(
          "shopify_product_id",
          rows.map((r) => r.shopify_product_id),
        );
      if (existingError) {
        throw new Error(`Failed to load existing products: ${existingError.message}`);
      }
      const existing = new Map(
        ((existingRows ?? []) as ExistingProduct[]).map((e) => [
          e.shopify_product_id,
          e,
        ]),
      );

      // Enrich new rows, rows never enriched, and rows whose text changed.
      const targets = rows.filter((r) => {
        const e = existing.get(r.shopify_product_id);
        return (
          !e ||
          e.ai_summary == null ||
          e.title !== r.title ||
          (e.description ?? null) !== (r.description ?? null)
        );
      });

      // Always keep tags already stored (incl. AI tags) so a failed or skipped
      // enrichment never loses them; a successful enrichment replaces them below.
      const upsertRows = rows.map((r) => {
        const e = existing.get(r.shopify_product_id);
        if (!e) return r;
        return { ...r, tags: unionTags(e.tags ?? [], r.tags ?? []) };
      });

      // Deliberately null a stale ai_summary (it describes old text) so the
      // next sync sees the product as unenriched and retries.
      const invalidateSummary = async (r: { shopify_product_id: string }) => {
        if (existing.get(r.shopify_product_id)?.ai_summary == null) return;
        const { error: e } = await db
          .from("products")
          .update({ ai_summary: null })
          .eq("shop_id", shopId)
          .eq("shopify_product_id", r.shopify_product_id);
        if (e) console.warn(`Failed to reset ai_summary: ${e.message}`);
      };

      const { error } = await db
        .from("products")
        .upsert(upsertRows, { onConflict: "shop_id,shopify_product_id" });
      if (error) throw new Error(`Failed to upsert products: ${error.message}`);
      count += rows.length;

      if (targets.length > 0 && !enrichmentEnabled()) {
        await mapLimit(targets, ENRICH_CONCURRENCY, invalidateSummary);
      } else if (targets.length > 0) {
        await mapLimit(targets, ENRICH_CONCURRENCY, async (r) => {
          try {
            const ai = await enrichProduct({
              title: r.title,
              description: r.description ?? "",
              imageUrl: r.image_url ?? undefined,
            });
            const { error: updateError } = await db
              .from("products")
              .update({
                tags: mergeTags(r.tags ?? [], ai.tags),
                ai_summary: ai.summary,
              })
              .eq("shop_id", shopId)
              .eq("shopify_product_id", r.shopify_product_id);
            if (updateError) throw new Error(updateError.message);
          } catch (err) {
            // Non-fatal: product keeps its stored tags; a stale summary is
            // nulled so the next sync retries.
            console.warn(
              `Enrichment failed for product ${r.shopify_product_id}: ${
                err instanceof Error ? err.message : "unknown error"
              }`,
            );
            await invalidateSummary(r);
          }
        });
      }
    }
    if (!page.products.pageInfo.hasNextPage) break;
    cursor = page.products.pageInfo.endCursor;
  }
  return count;
}
