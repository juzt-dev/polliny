import { after } from "next/server";
import { orderRef } from "@polliny/chain";
import * as attestor from "@/lib/attestor";
import {
  agentWalletsUsed,
  decideOrderEvent,
  expectsLock,
  orderIdOf,
} from "@/lib/shopify/events";
import { verifyWebhookHmac } from "@/lib/shopify/hmac";
import { syncProducts } from "@/lib/shopify/sync";
import {
  type WebhookShop,
  claimWebhookEvent,
  deactivateProduct,
  findShopByDomain,
  getCommission,
  loadAgentCodes,
  releaseWebhookEvent,
} from "@/lib/shopify/webhookStore";

const ORDER_TOPICS = new Set(["orders/paid", "orders/cancelled", "refunds/create"]);

type Outcome = Record<string, unknown> & { result: string };

async function handleOrder(
  topic: string,
  payload: unknown,
  shop: WebhookShop,
): Promise<Outcome> {
  const orderId = orderIdOf(topic, payload);
  if (!orderId) return { result: "ignore", reason: "missing order id" };

  const ref = Buffer.from(orderRef(shop.shop_domain, orderId)).toString("hex");
  let existing = (await getCommission(ref)) ?? undefined;
  if (!existing && topic !== "orders/paid") {
    // Out of order: the lock may have landed without its row being saved yet.
    existing =
      (await attestor.syncCommissionFromChain({ shop, shopifyOrderId: orderId })) ??
      undefined;
    if (
      !existing &&
      topic === "orders/cancelled" &&
      expectsLock(payload, await loadAgentCodes(shop.id))
    ) {
      // Its orders/paid lock is still pending: retry instead of dropping the cancel.
      throw new Error(`Order ${orderId} has an agent code but no lock yet`);
    }
  }
  const codes =
    topic === "orders/paid" && !existing
      ? await loadAgentCodes(shop.id)
      : new Map<string, string>();
  // Only an order attributed to exactly one agent needs the on-chain bps (an RPC call).
  const commissionBps =
    agentWalletsUsed(payload, codes).length === 1
      ? await attestor.getShopCommissionBps(shop.authority)
      : 0;

  const decision = decideOrderEvent(topic, payload, {
    codes,
    commissionBps,
    existing,
    now: new Date(),
  });
  switch (decision.kind) {
    case "ignore":
      return { result: "ignore", orderId, reason: decision.reason };
    case "lock": {
      const signature = await attestor.lock({
        shop,
        shopifyOrderId: orderId,
        agentWallet: decision.agentWallet,
        subtotalUnits: decision.subtotalUnits,
        amountUnits: decision.amountUnits,
      });
      return { result: "locked", orderId, signature };
    }
    case "cancel": {
      const signature = await attestor.cancel({
        shop,
        orderRefHex: ref,
        refundUnits: decision.refundUnits,
        memo: decision.memo,
      });
      return { result: "cancelled", orderId, signature };
    }
  }
}

async function handle(
  topic: string,
  payload: unknown,
  shop: WebhookShop,
): Promise<Outcome> {
  if (ORDER_TOPICS.has(topic)) return handleOrder(topic, payload, shop);

  switch (topic) {
    case "products/create":
    case "products/update":
      // A full catalog sync (all pages plus AI enrichment) can outlast
      // Shopify's 5 s budget, so it runs after the 200. The delivery is already
      // claimed, so a retried or repeated webhook id does not sync twice.
      after(async () => {
        try {
          const products = await syncProducts(shop.id);
          console.info(`[webhooks] ${shop.shop_domain} ${topic}: synced ${products} products`);
        } catch (err) {
          console.error(`[webhooks] ${shop.shop_domain} ${topic}: product sync failed`, err);
        }
      });
      return { result: "sync scheduled" };
    case "products/delete": {
      const id = (payload as { id?: unknown } | null)?.id;
      if (typeof id !== "number" && typeof id !== "string") {
        return { result: "ignore", reason: "missing product id" };
      }
      await deactivateProduct(shop.id, `gid://shopify/Product/${id}`);
      return { result: "deactivated", productId: String(id) };
    }
    default:
      return { result: "ignore", reason: `unhandled topic ${topic}` };
  }
}

const text = (body: string, status: number) => new Response(body, { status });

/**
 * Shopify webhook receiver: HMAC check against the shop's secret, dedupe on
 * X-Shopify-Webhook-Id, then attribute and lock/cancel on chain. Transient
 * failures answer 500 (and forget the delivery) so Shopify retries.
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const shopDomain = request.headers.get("x-shopify-shop-domain")?.trim().toLowerCase();
  const topic = request.headers.get("x-shopify-topic") ?? "";
  const webhookId = request.headers.get("x-shopify-webhook-id");
  const hmac = request.headers.get("x-shopify-hmac-sha256") ?? "";

  let shop: WebhookShop | null;
  try {
    shop = shopDomain ? await findShopByDomain(shopDomain) : null;
  } catch (err) {
    console.error("[webhooks] shop lookup failed", err);
    return text("error", 500);
  }
  const secret = shop?.webhook_secret || process.env.SHOPIFY_API_SECRET || "";
  if (!shop || !verifyWebhookHmac(rawBody, hmac, secret)) {
    return text("unauthorized", 401);
  }
  if (!webhookId) return text("missing webhook id", 400);

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    console.warn(`[webhooks] ${topic} ${webhookId}: invalid JSON body, ignored`);
    return text("ignored", 200);
  }

  try {
    if (!(await claimWebhookEvent(webhookId, topic))) {
      return text("duplicate", 200);
    }
  } catch (err) {
    console.error("[webhooks] could not record delivery", err);
    return text("error", 500);
  }

  const log = `[webhooks] ${shop.shop_domain} ${topic} ${webhookId}`;
  try {
    const outcome = await handle(topic, payload, shop);
    console.info(log, outcome);
    return text("ok", 200);
  } catch (err) {
    if (err instanceof attestor.PermanentError) {
      console.warn(`${log}: ${err.message}`);
      return text("ok", 200);
    }
    console.error(`${log}: failed, Shopify will retry`, err);
    try {
      await releaseWebhookEvent(webhookId);
    } catch (releaseErr) {
      console.error(`${log}: could not release delivery`, releaseErr);
    }
    return text("error", 500);
  }
}
