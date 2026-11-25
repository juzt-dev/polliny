import "server-only";
import { getDb } from "@/lib/db";
import type { CommissionStatus } from "@/lib/shopify/events";

// ---- Registration nonces ----

/** Pending nonces kept per wallet; older ones are dropped on each new request. */
export const MAX_PENDING_NONCES = 5;

/**
 * Store a sign-in nonce, drop this wallet's expired ones and keep only its
 * newest MAX_PENDING_NONCES (the nonce route is unauthenticated, so anyone can
 * request nonces for any wallet).
 */
export async function createNonce(
  wallet: string,
  nonce: string,
  expiresAt: Date,
): Promise<void> {
  const db = getDb();
  const { error: cleanupErr } = await db
    .from("agent_nonces")
    .delete()
    .eq("wallet", wallet)
    .lt("expires_at", new Date().toISOString());
  if (cleanupErr) throw new Error(`Failed to prune nonces: ${cleanupErr.message}`);

  const { error } = await db
    .from("agent_nonces")
    .insert({ wallet, nonce, expires_at: expiresAt.toISOString() });
  if (error) throw new Error(`Failed to store nonce: ${error.message}`);

  // Every nonce has the same TTL, so the latest expiry is the newest request.
  const { data: excess, error: excessErr } = await db
    .from("agent_nonces")
    .select("nonce")
    .eq("wallet", wallet)
    .order("expires_at", { ascending: false })
    .range(MAX_PENDING_NONCES, MAX_PENDING_NONCES + 999);
  if (excessErr) throw new Error(`Failed to read nonces: ${excessErr.message}`);
  if (excess.length > 0) {
    const { error: capErr } = await db
      .from("agent_nonces")
      .delete()
      .eq("wallet", wallet)
      .in(
        "nonce",
        excess.map((n) => n.nonce),
      );
    if (capErr) throw new Error(`Failed to cap nonces: ${capErr.message}`);
  }
}

export type NonceRow = { nonce: string; expires_at: string };

/** One stored nonce of a wallet (expired or not), or null if unknown/used. */
export async function getNonce(wallet: string, nonce: string): Promise<NonceRow | null> {
  const { data, error } = await getDb()
    .from("agent_nonces")
    .select("nonce, expires_at")
    .eq("wallet", wallet)
    .eq("nonce", nonce)
    .maybeSingle();
  if (error) throw new Error(`Failed to read nonce: ${error.message}`);
  return data;
}

/** Delete a nonce; false when it was already gone (used by a concurrent request). */
export async function consumeNonce(wallet: string, nonce: string): Promise<boolean> {
  const { data, error } = await getDb()
    .from("agent_nonces")
    .delete()
    .eq("wallet", wallet)
    .eq("nonce", nonce)
    .select("nonce");
  if (error) throw new Error(`Failed to consume nonce: ${error.message}`);
  return data.length > 0;
}

// ---- Agents ----

/** Insert the agent; an already registered wallet keeps its first row. */
export async function upsertAgent(wallet: string, registeredTx: string): Promise<void> {
  const { error } = await getDb()
    .from("agents")
    .upsert(
      { wallet, registered_tx: registeredTx },
      { onConflict: "wallet", ignoreDuplicates: true },
    );
  if (error) throw new Error(`Failed to save agent: ${error.message}`);
}

export async function isAgentRegistered(wallet: string): Promise<boolean> {
  const { data, error } = await getDb()
    .from("agents")
    .select("wallet")
    .eq("wallet", wallet)
    .maybeSingle();
  if (error) throw new Error(`Failed to read agent: ${error.message}`);
  return data !== null;
}

// ---- Products and links ----

/** A `search_products` row (the generated types miss the nullable columns). */
export type ProductSearchRow = {
  product_id: string;
  title: string;
  handle: string | null;
  price_cents: number | null;
  image_url: string | null;
  shop_id: string;
  shop_domain: string;
  shop_authority: string;
  rank: number;
  shop_clicks: number;
};

/** Active products matching `q` (full text), best ts_rank first. */
export async function searchProducts(args: {
  q: string;
  maxPriceCents: number | null;
  limit: number;
}): Promise<ProductSearchRow[]> {
  const { data, error } = await getDb().rpc("search_products", {
    q: args.q,
    ...(args.maxPriceCents !== null ? { max_price_cents: args.maxPriceCents } : {}),
    lim: args.limit,
  });
  if (error) throw new Error(`Failed to search products: ${error.message}`);
  return data as ProductSearchRow[];
}

/** The product when it exists and is active, else null. */
export async function getActiveProduct(
  productId: string,
): Promise<{ id: string; shop_id: string } | null> {
  const { data, error } = await getDb()
    .from("products")
    .select("id, shop_id")
    .eq("id", productId)
    .eq("active", true)
    .maybeSingle();
  if (error) throw new Error(`Failed to read product: ${error.message}`);
  return data;
}

/** Insert a link; false when the token is already taken. */
export async function insertLink(
  token: string,
  agentWallet: string,
  productId: string,
): Promise<boolean> {
  const { error } = await getDb()
    .from("links")
    .insert({ token, agent_wallet: agentWallet, product_id: productId });
  if (error?.code === "23505") return false;
  if (error) throw new Error(`Failed to save link: ${error.message}`);
  return true;
}

export type LinkTarget = {
  shop_id: string;
  agent_wallet: string;
  handle: string | null;
  shop_domain: string;
};

/** Where a link token sends the buyer, or null for an unknown token. */
export async function getLinkTarget(token: string): Promise<LinkTarget | null> {
  const { data, error } = await getDb()
    .from("links")
    .select("agent_wallet, products!inner(handle, shop_id, shops!inner(shop_domain))")
    .eq("token", token)
    .maybeSingle();
  if (error) throw new Error(`Failed to read link: ${error.message}`);
  if (!data) return null;
  return {
    agent_wallet: data.agent_wallet,
    shop_id: data.products.shop_id,
    handle: data.products.handle,
    shop_domain: data.products.shops.shop_domain,
  };
}

export async function recordClick(token: string): Promise<void> {
  const { error } = await getDb().from("clicks").insert({ token });
  if (error) throw new Error(`Failed to record click: ${error.message}`);
}

// ---- Earnings ----

export type AgentCommission = {
  order_ref: string;
  status: CommissionStatus;
  amount_units: number;
  unlock_ts: string | null;
  lock_tx: string | null;
  shop_authority: string;
};

/** The agent's commissions, newest first, with their shop's authority. */
export async function listAgentCommissions(wallet: string): Promise<AgentCommission[]> {
  const { data, error } = await getDb()
    .from("commissions")
    .select("order_ref, status, amount_units, unlock_ts, lock_tx, shops!inner(authority)")
    .eq("agent_wallet", wallet)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Failed to read commissions: ${error.message}`);
  return data.map(({ shops, ...row }) => ({
    ...row,
    status: row.status as CommissionStatus,
    shop_authority: shops.authority,
  }));
}

export async function updateCommissionStatus(
  orderRef: string,
  status: CommissionStatus,
): Promise<void> {
  const { error } = await getDb()
    .from("commissions")
    .update({ status })
    .eq("order_ref", orderRef);
  if (error) throw new Error(`Failed to update commission: ${error.message}`);
}
