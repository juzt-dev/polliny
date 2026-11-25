import "server-only";
import { getDb } from "@/lib/db";
import type { CommissionStatus } from "@/lib/shopify/events";

/** A shop row without its Shopify secrets (they never leave the server). */
export type ShopRow = {
  id: string;
  authority: string;
  shop_domain: string;
  buyer_discount_pct: number;
  /** Whether an Admin API token and webhook secret are saved. */
  credentials_saved: boolean;
};

export async function getShopByAuthority(authority: string): Promise<ShopRow | null> {
  const { data, error } = await getDb()
    .from("shops")
    .select("id, authority, shop_domain, buyer_discount_pct, shopify_token, webhook_secret")
    .eq("authority", authority)
    .maybeSingle();
  if (error) throw new Error(`Failed to read shop: ${error.message}`);
  if (!data) return null;
  const { shopify_token, webhook_secret, ...shop } = data;
  return { ...shop, credentials_saved: Boolean(shopify_token && webhook_secret) };
}

export type ShopProduct = {
  id: string;
  title: string;
  handle: string | null;
  price_cents: number | null;
  image_url: string | null;
  active: boolean;
};

export async function listShopProducts(
  shopId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<ShopProduct[]> {
  let query = getDb()
    .from("products")
    .select("id, title, handle, price_cents, image_url, active")
    .eq("shop_id", shopId);
  if (opts.activeOnly) query = query.eq("active", true);
  const { data, error } = await query.order("title").limit(200);
  if (error) throw new Error(`Failed to read products: ${error.message}`);
  return data;
}

/**
 * Sets a product's `active` flag when it belongs to `authority`'s shop.
 * "forbidden" when it belongs to another shop.
 */
export async function setProductActive(
  productId: string,
  authority: string,
  active: boolean,
): Promise<"ok" | "not_found" | "forbidden"> {
  const db = getDb();
  const { data, error } = await db
    .from("products")
    .select("id, shops!inner(authority)")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read product: ${error.message}`);
  if (!data) return "not_found";
  if (data.shops.authority !== authority) return "forbidden";
  const { error: updateError } = await db.from("products").update({ active }).eq("id", productId);
  if (updateError) throw new Error(`Failed to update product: ${updateError.message}`);
  return "ok";
}

/** Updates the buyer discount of `authority`'s shop; false when it has no shop row. */
export async function setBuyerDiscount(authority: string, pct: number): Promise<boolean> {
  const { data, error } = await getDb()
    .from("shops")
    .update({ buyer_discount_pct: pct })
    .eq("authority", authority)
    .select("id");
  if (error) throw new Error(`Failed to update discount: ${error.message}`);
  return data.length > 0;
}

export type ShopCommission = {
  order_ref: string;
  agent_wallet: string;
  status: CommissionStatus;
  subtotal_units: number;
  amount_units: number;
  unlock_ts: string | null;
  lock_tx: string | null;
  cancel_tx: string | null;
  release_tx: string | null;
  created_at: string;
};

/** The shop's newest commissions first. */
export async function listShopCommissions(shopId: string, limit = 50): Promise<ShopCommission[]> {
  const { data, error } = await getDb()
    .from("commissions")
    .select(
      "order_ref, agent_wallet, status, subtotal_units, amount_units, unlock_ts, lock_tx, cancel_tx, release_tx, created_at",
    )
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to read commissions: ${error.message}`);
  return data.map((row) => ({ ...row, status: row.status as CommissionStatus }));
}

/** Saves a status read back from chain (and the release tx when known). */
export async function saveCommissionChainState(
  orderRef: string,
  status: CommissionStatus,
  releaseTx: string | null,
): Promise<void> {
  const { error } = await getDb()
    .from("commissions")
    .update({ status, ...(releaseTx ? { release_tx: releaseTx } : {}) })
    .eq("order_ref", orderRef);
  if (error) throw new Error(`Failed to update commission: ${error.message}`);
}
