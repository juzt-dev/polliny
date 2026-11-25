import { fetchShopAccount } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireShopSession } from "@/lib/session";
import { normalizeShopDomain } from "@/lib/shopify/client";
import { connectShop } from "@/lib/shopify/connect";
import { syncProducts } from "@/lib/shopify/sync";
import { registerWebhooks } from "@/lib/shopify/webhooks";

const MAX_SECRET_LENGTH = 512;

function secretField(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_SECRET_LENGTH ? trimmed : null;
}

const message = (err: unknown) => (err instanceof Error ? err.message : "unknown error");

/**
 * `POST /api/shop/connect { shopDomain, accessToken, webhookSecret }` for the
 * signed-in shop wallet: saves the store (token and secret are write-only),
 * subscribes the webhooks, then imports the products. The on-chain Shop must
 * exist first (the browser sends `create_shop`).
 */
export async function POST(request: Request): Promise<Response> {
  const session = requireShopSession(request);
  if (session instanceof Response) return session;

  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");
  let shopDomain: string;
  try {
    shopDomain = normalizeShopDomain(typeof body.shopDomain === "string" ? body.shopDomain : "");
  } catch {
    return jsonError(400, "store domain must look like your-store.myshopify.com");
  }
  const accessToken = secretField(body.accessToken);
  const webhookSecret = secretField(body.webhookSecret);
  if (!accessToken) return jsonError(400, "Admin API access token is required");
  if (!webhookSecret) return jsonError(400, "API secret key is required");

  try {
    if (!(await fetchShopAccount(session.authority))) {
      return jsonError(409, "create the on-chain shop first");
    }
  } catch (err) {
    return internalError("shop/connect", err);
  }

  let shopId: string;
  try {
    ({ shopId } = await connectShop({
      authority: session.authority,
      shopDomain,
      accessToken,
      webhookSecret,
    }));
  } catch (err) {
    if (/shop_domain/.test(message(err))) {
      return jsonError(409, "this store is already connected to another wallet");
    }
    if (/^Shopify/.test(message(err))) {
      return jsonError(502, `Shopify did not accept the token: ${message(err)}`);
    }
    return internalError("shop/connect", err);
  }

  try {
    await registerWebhooks(shopId);
  } catch (err) {
    console.error("[shop/connect] webhooks", err);
    return jsonError(502, `Store saved, but webhook setup failed: ${message(err)}`);
  }
  try {
    const productsSynced = await syncProducts(shopId);
    return Response.json({ shopDomain, productsSynced });
  } catch (err) {
    console.error("[shop/connect] sync", err);
    return jsonError(502, `Store saved, but product import failed: ${message(err)}`);
  }
}
