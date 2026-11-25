import "server-only";
import { getDb } from "@/lib/db";
import { normalizeShopDomain, shopifyGraphql } from "./client";

/**
 * Connect a shop (no OAuth): the owner pastes the store domain, the Admin API
 * access token of a custom app, and that app's API secret (used for webhook HMAC).
 * Validates the token with a cheap shop query, then upserts keyed by authority.
 */
export async function connectShop(input: {
  authority: string;
  shopDomain: string;
  accessToken: string;
  webhookSecret: string;
}): Promise<{ shopId: string }> {
  const shopDomain = normalizeShopDomain(input.shopDomain);
  if (!input.accessToken) throw new Error("accessToken is required");
  if (!input.webhookSecret) throw new Error("webhookSecret is required");

  await shopifyGraphql<{ shop: { name: string; myshopifyDomain: string } }>(
    shopDomain,
    input.accessToken,
    "{ shop { name myshopifyDomain } }",
  );

  const { data, error } = await getDb()
    .from("shops")
    .upsert(
      {
        authority: input.authority,
        shop_domain: shopDomain,
        shopify_token: input.accessToken,
        webhook_secret: input.webhookSecret,
      },
      { onConflict: "authority" },
    )
    .select("id")
    .single();
  if (error) throw new Error(`Failed to save shop: ${error.message}`);
  return { shopId: data.id };
}
