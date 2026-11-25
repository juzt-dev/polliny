import "server-only";
import { getDb } from "@/lib/db";
import type { Database } from "@/lib/database.types";
import { shopifyGraphql } from "./client";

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
      const { error } = await db
        .from("products")
        .upsert(rows, { onConflict: "shop_id,shopify_product_id" });
      if (error) throw new Error(`Failed to upsert products: ${error.message}`);
      count += rows.length;
    }
    if (!page.products.pageInfo.hasNextPage) break;
    cursor = page.products.pageInfo.endCursor;
  }
  return count;
}
