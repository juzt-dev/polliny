import "server-only";
import { randomInt } from "node:crypto";
import { getDb } from "@/lib/db";
import { assertNoUserErrors, shopifyGraphql, type UserError } from "./client";
import { getShopCredentials } from "./sync";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function rand4(): string {
  let out = "";
  for (let i = 0; i < 4; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** `POL-<first 6 chars of wallet, uppercased>-<4 chars [A-Z0-9]>`. */
export function makeAgentCode(wallet: string, rand: string = rand4()): string {
  return `POL-${wallet.slice(0, 6).toUpperCase()}-${rand}`;
}

const DISCOUNT_CREATE = `
  mutation DiscountCreate($input: DiscountCodeBasicInput!) {
    discountCodeBasicCreate(basicCodeDiscount: $input) {
      codeDiscountNode { id }
      userErrors { field message }
    }
  }
`;

type DiscountCreateResult = {
  discountCodeBasicCreate: {
    codeDiscountNode: { id: string } | null;
    userErrors: UserError[];
  };
};

async function readCode(shopId: string, agentWallet: string) {
  const { data, error } = await getDb()
    .from("agent_codes")
    .select("discount_code")
    .eq("shop_id", shopId)
    .eq("agent_wallet", agentWallet)
    .maybeSingle();
  if (error) throw new Error(`Failed to read agent code: ${error.message}`);
  return data?.discount_code ?? null;
}

/**
 * Idempotently return the agent's discount code for a shop, creating the
 * Shopify discount (shop's buyer_discount_pct, all customers/items, no end)
 * and the `agent_codes` row on first call.
 */
export async function ensureAgentCode(
  shopId: string,
  agentWallet: string,
): Promise<string> {
  const existing = await readCode(shopId, agentWallet);
  if (existing) return existing;

  const db = getDb();
  const { data: agent, error: agentErr } = await db
    .from("agents")
    .select("wallet")
    .eq("wallet", agentWallet)
    .maybeSingle();
  if (agentErr) throw new Error(`Failed to read agent: ${agentErr.message}`);
  if (!agent) {
    throw new Error(
      `Agent ${agentWallet} is not registered; register the agent before creating a discount code`,
    );
  }

  const shop = await getShopCredentials(shopId);
  const code = makeAgentCode(agentWallet);
  const result = await shopifyGraphql<DiscountCreateResult>(
    shop.shop_domain,
    shop.shopify_token,
    DISCOUNT_CREATE,
    {
      input: {
        title: `Polliny agent ${code}`,
        code,
        startsAt: new Date().toISOString(),
        customerSelection: { all: true },
        customerGets: {
          value: { percentage: shop.buyer_discount_pct / 100 },
          items: { all: true },
        },
        appliesOncePerCustomer: false,
      },
    },
  );
  const payload = result.discountCodeBasicCreate;
  assertNoUserErrors("discountCodeBasicCreate", payload.userErrors);

  const { error: insertErr } = await db.from("agent_codes").insert({
    shop_id: shopId,
    agent_wallet: agentWallet,
    discount_code: code,
    shopify_discount_id: payload.codeDiscountNode?.id ?? null,
  });
  if (insertErr) {
    if (insertErr.code === "23505") {
      // Lost a race with a concurrent call: return the stored code.
      const stored = await readCode(shopId, agentWallet);
      if (stored) return stored;
    }
    throw new Error(`Failed to store agent code: ${insertErr.message}`);
  }
  return code;
}
