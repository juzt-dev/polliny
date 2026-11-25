import { randomInt } from "node:crypto";
import { getActiveProduct, insertLink, isAgentRegistered } from "@/lib/agentStore";
import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { ensureAgentCode } from "@/lib/shopify/discounts";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const TOKEN_LENGTH = 10;
const TOKEN_ATTEMPTS = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function newToken(): string {
  let token = "";
  for (let i = 0; i < TOKEN_LENGTH; i++) token += BASE62[randomInt(BASE62.length)];
  return token;
}

function publicBaseUrl(): string {
  const base = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) throw new Error("Missing required environment variable: PUBLIC_BASE_URL");
  return base;
}

/**
 * `POST /api/links { wallet, productId }` → `{ url }`, a tracked link that
 * applies the agent's discount code for the product's shop.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");
  const wallet = parseWallet(body.wallet)?.toBase58();
  if (!wallet) return jsonError(400, "invalid wallet");
  const productId = body.productId;
  if (typeof productId !== "string" || !UUID.test(productId)) {
    return jsonError(400, "invalid productId");
  }

  try {
    const base = publicBaseUrl();
    if (!(await isAgentRegistered(wallet))) {
      return jsonError(
        403,
        "agent not registered: run the `register` tool (polliny-mcp) or POST /api/agents/register first",
      );
    }
    const product = await getActiveProduct(productId);
    if (!product) return jsonError(404, "product not found");

    await ensureAgentCode(product.shop_id, wallet);
    for (let attempt = 0; attempt < TOKEN_ATTEMPTS; attempt++) {
      const token = newToken();
      if (await insertLink(token, wallet, product.id)) {
        return Response.json({ url: `${base}/r/${token}` });
      }
    }
    throw new Error(`No free link token after ${TOKEN_ATTEMPTS} attempts`);
  } catch (err) {
    return internalError("links", err);
  }
}
