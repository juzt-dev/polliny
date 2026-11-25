import "server-only";
import { PROGRAM_ID, shopPda, vaultPda } from "@polliny/chain";
import {
  fetchCommissionStatus,
  fetchShopAccount,
  findLatestCommissionTx,
  getTreasury,
  parseWallet,
} from "@/lib/chain";
import {
  type ShopCommission,
  getShopByAuthority,
  listShopCommissions,
  listShopProducts,
  saveCommissionChainState,
} from "@/lib/shopStore";
import type { CommissionView, ShopView } from "@/lib/views";

/**
 * A Locked row past its unlock time may have been released on chain (by the
 * agent or the dashboard button); read the account back and save the change,
 * with the release tx. Keeps the stored row when the chain read fails.
 */
async function refreshCommission(
  authority: string,
  row: ShopCommission,
  now: number,
): Promise<ShopCommission> {
  if (row.status !== "Locked" || !row.unlock_ts) return row;
  if (new Date(row.unlock_ts).getTime() > now) return row;
  try {
    const status = await fetchCommissionStatus(authority, row.order_ref);
    if (!status || status === row.status) return row;
    const releaseTx =
      status === "Released" ? await findLatestCommissionTx(authority, row.order_ref) : null;
    await saveCommissionChainState(row.order_ref, status, releaseTx);
    return { ...row, status, release_tx: releaseTx ?? row.release_tx };
  } catch (err) {
    console.error(`[shopView] could not refresh ${row.order_ref}`, err);
    return row;
  }
}

function toCommissionView(row: ShopCommission): CommissionView {
  return {
    orderRef: row.order_ref,
    agentWallet: row.agent_wallet,
    status: row.status,
    amountUnits: String(row.amount_units),
    subtotalUnits: String(row.subtotal_units),
    unlockAt: row.unlock_ts,
    lockTx: row.lock_tx,
    cancelTx: row.cancel_tx,
    releaseTx: row.release_tx,
    createdAt: row.created_at,
  };
}

/**
 * Everything the dashboard and /demo show for one shop authority: chain
 * balances and counters, the DB shop, its products and commissions.
 * `publicView` lists only active products.
 */
export async function loadShopView(
  authority: string,
  opts: { publicView: boolean },
): Promise<ShopView> {
  const key = parseWallet(authority);
  if (!key) throw new Error(`Invalid shop authority: ${authority}`);
  const shop = shopPda(key);

  const [onchain, treasury, row] = await Promise.all([
    fetchShopAccount(authority),
    getTreasury().catch((err: unknown) => {
      console.error("[shopView] could not read config treasury", err);
      return null;
    }),
    getShopByAuthority(authority),
  ]);

  const now = Date.now();
  const [products, commissions] = row
    ? await Promise.all([
        listShopProducts(row.id, { activeOnly: opts.publicView }),
        listShopCommissions(row.id).then((rows) =>
          Promise.all(rows.map((r) => refreshCommission(authority, r, now))),
        ),
      ])
    : [[], []];

  return {
    authority,
    shopPda: shop.toBase58(),
    vaultPda: vaultPda(shop).toBase58(),
    programId: PROGRAM_ID.toBase58(),
    treasury,
    onchain,
    shop: row
      ? {
          shopDomain: row.shop_domain,
          buyerDiscountPct: row.buyer_discount_pct,
          credentialsSaved: row.credentials_saved,
        }
      : null,
    products: products.map((p) => ({
      id: p.id,
      title: p.title,
      priceCents: p.price_cents,
      imageUrl: p.image_url,
      active: p.active,
      url: row && p.handle ? `https://${row.shop_domain}/products/${p.handle}` : null,
    })),
    commissions: commissions.map(toCommissionView),
    serverNow: new Date(now).toISOString(),
  };
}

/** `DEMO_SHOP_AUTHORITY`, validated. */
export function demoShopAuthority(): string {
  const value = process.env.DEMO_SHOP_AUTHORITY?.trim();
  if (!value || !parseWallet(value)) {
    throw new Error("DEMO_SHOP_AUTHORITY must be set to the demo shop's base58 authority");
  }
  return value;
}

const DEMO_CACHE_MS = 3_000;
let demoCache: { at: number; view: Promise<ShopView> } | undefined;

/**
 * The public demo view, shared for 3 s across requests: every open /demo tab
 * polls every 5 s, and each build costs several RPC calls.
 */
export function loadDemoView(): Promise<ShopView> {
  const now = Date.now();
  if (demoCache && now - demoCache.at < DEMO_CACHE_MS) return demoCache.view;
  const view = loadShopView(demoShopAuthority(), { publicView: true });
  demoCache = { at: now, view };
  view.catch(() => {
    if (demoCache?.view === view) demoCache = undefined;
  });
  return view;
}
