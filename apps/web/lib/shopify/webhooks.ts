import "server-only";
import { shopifyGraphql, type UserError } from "./client";
import { getShopCredentials } from "./sync";

export const WEBHOOK_TOPICS = [
  "ORDERS_PAID",
  "ORDERS_CANCELLED",
  "REFUNDS_CREATE",
  "PRODUCTS_CREATE",
  "PRODUCTS_UPDATE",
  "PRODUCTS_DELETE",
] as const;

const WEBHOOK_CREATE = `
  mutation WebhookCreate($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }
`;

type WebhookCreateResult = {
  webhookSubscriptionCreate: { userErrors: UserError[] };
};

/** Shopify reports a duplicate subscription as a userError containing "already been taken". */
function isAlreadyTaken(e: UserError): boolean {
  return /already (been )?taken/i.test(e.message);
}

/** Subscribe the shop to all webhook topics. Duplicates count as success. */
export async function registerWebhooks(shopId: string): Promise<void> {
  const baseUrl = process.env.PUBLIC_BASE_URL;
  if (!baseUrl) throw new Error("Missing required environment variable: PUBLIC_BASE_URL");
  const callbackUrl = `${baseUrl.replace(/\/+$/, "")}/api/shopify/webhooks`;
  const shop = await getShopCredentials(shopId);

  for (const topic of WEBHOOK_TOPICS) {
    const result = await shopifyGraphql<WebhookCreateResult>(
      shop.shop_domain,
      shop.shopify_token,
      WEBHOOK_CREATE,
      { topic, sub: { callbackUrl, format: "JSON" } },
    );
    const errors = result.webhookSubscriptionCreate.userErrors.filter(
      (e) => !isAlreadyTaken(e),
    );
    if (errors.length > 0) {
      throw new Error(
        `webhookSubscriptionCreate(${topic}) failed: ${errors.map((e) => e.message).join("; ")}`,
      );
    }
  }
}
