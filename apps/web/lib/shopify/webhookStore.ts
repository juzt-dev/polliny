import "server-only";
import { getDb } from "@/lib/db";
import type { CommissionRow } from "./events";

export type WebhookShop = {
  id: string;
  authority: string;
  shop_domain: string;
  webhook_secret: string | null;
};

/** The shop row for a `X-Shopify-Shop-Domain` header, or null if unknown. */
export async function findShopByDomain(
  shopDomain: string,
): Promise<WebhookShop | null> {
  const { data, error } = await getDb()
    .from("shops")
    .select("id, authority, shop_domain, webhook_secret")
    .eq("shop_domain", shopDomain)
    .maybeSingle();
  if (error) throw new Error(`Failed to load shop: ${error.message}`);
  return data;
}

/**
 * Record a webhook delivery (insert, on conflict do nothing).
 * Returns false when this webhook id was already recorded.
 */
export async function claimWebhookEvent(
  id: string,
  topic: string,
): Promise<boolean> {
  const { data, error } = await getDb()
    .from("webhook_events")
    .upsert({ id, topic }, { onConflict: "id", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`Failed to record webhook: ${error.message}`);
  return data.length > 0;
}

/** Forget a delivery so Shopify's retry of it is processed again. */
export async function releaseWebhookEvent(id: string): Promise<void> {
  const { error } = await getDb().from("webhook_events").delete().eq("id", id);
  if (error) throw new Error(`Failed to release webhook: ${error.message}`);
}

export async function getCommission(
  orderRefHex: string,
): Promise<CommissionRow | null> {
  const { data, error } = await getDb()
    .from("commissions")
    .select("*")
    .eq("order_ref", orderRefHex)
    .maybeSingle();
  if (error) throw new Error(`Failed to load commission: ${error.message}`);
  return data;
}

/** Uppercased discount code -> agent wallet for one shop. */
export async function loadAgentCodes(
  shopId: string,
): Promise<Map<string, string>> {
  const { data, error } = await getDb()
    .from("agent_codes")
    .select("discount_code, agent_wallet")
    .eq("shop_id", shopId);
  if (error) throw new Error(`Failed to load agent codes: ${error.message}`);
  return new Map(
    data.map((r) => [r.discount_code.toUpperCase(), r.agent_wallet]),
  );
}

export async function deactivateProduct(
  shopId: string,
  shopifyProductGid: string,
): Promise<void> {
  const { error } = await getDb()
    .from("products")
    .update({ active: false })
    .eq("shop_id", shopId)
    .eq("shopify_product_id", shopifyProductGid);
  if (error) throw new Error(`Failed to deactivate product: ${error.message}`);
}
