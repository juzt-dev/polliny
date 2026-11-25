import "server-only";
import { Program } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  type Polliny,
  USDC_MINT,
  agentPda,
  assertDevnet,
  commissionPda,
  configPda,
  parseRpcUrl,
  shopPda,
} from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { COMMISSION_STATUSES, type CommissionStatus } from "@/lib/shopify/events";
import type { OnchainShop } from "@/lib/views";

/** Read-only view of the program: no signer, devnet checked once per process. */
export type ChainContext = {
  connection: Connection;
  program: Program<Polliny>;
};

let chainPromise: Promise<ChainContext> | undefined;

/** Test helper: use a stub connection/program instead of SOLANA_RPC_URL. */
export function setChainForTests(ctx: ChainContext | undefined): void {
  chainPromise = ctx ? Promise.resolve(ctx) : undefined;
}

/** Connection + Program from SOLANA_RPC_URL, refusing anything but devnet. */
export function getChain(): Promise<ChainContext> {
  chainPromise ??= (async () => {
    const url = process.env.SOLANA_RPC_URL?.trim();
    if (!url) {
      throw new Error("Missing required environment variable: SOLANA_RPC_URL");
    }
    const connection = new Connection(parseRpcUrl(url).toString(), "confirmed");
    await assertDevnet(connection);
    const program = new Program<Polliny>(idl as Polliny, { connection });
    return { connection, program };
  })().catch((err: unknown) => {
    // Do not cache a failure (e.g. RPC down): the next request retries it.
    chainPromise = undefined;
    throw err;
  });
  return chainPromise;
}

const BASE58_PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The wallet as a PublicKey when it is a canonical base58 32-byte key, else null. */
export function parseWallet(value: unknown): PublicKey | null {
  if (typeof value !== "string" || !BASE58_PUBKEY.test(value)) return null;
  try {
    const key = new PublicKey(value);
    return key.toBase58() === value ? key : null;
  } catch {
    return null;
  }
}

/** Anchor decodes an enum as `{ locked: {} }`; map it to the DB string. */
export function commissionStatusOf(status: object): CommissionStatus {
  const key = Object.keys(status)[0] ?? "";
  const name = key.charAt(0).toUpperCase() + key.slice(1);
  const found = COMMISSION_STATUSES.find((s) => s === name);
  if (!found) throw new Error(`Unknown commission status ${key}`);
  return found;
}

function toPubkey(value: string, label: string): PublicKey {
  const key = parseWallet(value);
  if (!key) throw new Error(`Invalid ${label}: ${value}`);
  return key;
}

/** Whether the permissionless `register_agent` created this wallet's Agent account. */
export async function agentAccountExists(wallet: string): Promise<boolean> {
  const { program } = await getChain();
  const agent = await program.account.agent.fetchNullable(
    agentPda(toPubkey(wallet, "agent wallet")),
  );
  return agent !== null;
}

export type ShopStats = {
  commissionBps: number;
  ordersLocked: number;
  ordersCancelled: number;
  /** orders_cancelled / max(orders_locked, 1). */
  refundRate: number;
};

const SHOP_STATS_TTL_MS = 60_000;
const shopStatsCache = new Map<string, { at: number; stats: ShopStats | null }>();

/** Test helper: forget cached shop stats. */
export function clearShopStatsCache(): void {
  shopStatsCache.clear();
}

/**
 * The on-chain Shop counters for a shop authority (null when the Shop account
 * does not exist), cached per process for 60 s.
 */
export async function getShopStats(authority: string): Promise<ShopStats | null> {
  const hit = shopStatsCache.get(authority);
  if (hit && Date.now() - hit.at < SHOP_STATS_TTL_MS) return hit.stats;

  const { program } = await getChain();
  const shop = await program.account.shop.fetchNullable(
    shopPda(toPubkey(authority, "shop authority")),
  );
  let stats: ShopStats | null = null;
  if (shop) {
    const ordersLocked = Number(shop.ordersLocked.toString());
    const ordersCancelled = Number(shop.ordersCancelled.toString());
    stats = {
      commissionBps: shop.commissionBps,
      ordersLocked,
      ordersCancelled,
      refundRate: ordersCancelled / Math.max(ordersLocked, 1),
    };
  }
  shopStatsCache.set(authority, { at: Date.now(), stats });
  return stats;
}

/** The Shop account of an authority, uncached (balances change), or null if not created. */
export async function fetchShopAccount(authority: string): Promise<OnchainShop | null> {
  const { program } = await getChain();
  const shop = await program.account.shop.fetchNullable(
    shopPda(toPubkey(authority, "shop authority")),
  );
  if (!shop) return null;
  return {
    commissionBps: shop.commissionBps,
    holdSeconds: Number(shop.holdSeconds.toString()),
    freeUnits: shop.freeBalance.toString(),
    lockedUnits: shop.lockedBalance.toString(),
    ordersLocked: Number(shop.ordersLocked.toString()),
    ordersCancelled: Number(shop.ordersCancelled.toString()),
    ordersUnfunded: Number(shop.ordersUnfunded.toString()),
    amountReleasedUnits: shop.amountReleased.toString(),
  };
}

let treasuryPromise: Promise<string> | undefined;

/** `Config.treasury` (base58); `release` needs it and it cannot be derived. Cached per process. */
export function getTreasury(): Promise<string> {
  treasuryPromise ??= (async () => {
    const { program } = await getChain();
    const config = await program.account.config.fetch(configPda());
    return config.treasury.toBase58();
  })().catch((err: unknown) => {
    treasuryPromise = undefined;
    throw err;
  });
  return treasuryPromise;
}

/** A wallet's SOL (lamports) and devnet USDC (base units; 0 when it has no USDC account). */
export async function fetchWalletBalances(
  wallet: string,
): Promise<{ lamports: number; usdcUnits: string }> {
  const { connection } = await getChain();
  const owner = toPubkey(wallet, "wallet");
  const [lamports, tokens] = await Promise.all([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, { mint: USDC_MINT }),
  ]);
  const usdcUnits = tokens.value.reduce((sum, { account }) => {
    const amount: unknown = account.data.parsed?.info?.tokenAmount?.amount;
    return typeof amount === "string" && /^\d+$/.test(amount) ? sum + BigInt(amount) : sum;
  }, 0n);
  return { lamports, usdcUnits: usdcUnits.toString() };
}

/**
 * The newest successful transaction that touched a commission account. Once
 * the commission is Released, that is the `release` (nothing touches it after).
 */
export async function findLatestCommissionTx(
  shopAuthority: string,
  orderRefHex: string,
): Promise<string | null> {
  const { connection } = await getChain();
  const pda = commissionPda(
    shopPda(toPubkey(shopAuthority, "shop authority")),
    Buffer.from(orderRefHex, "hex"),
  );
  const sigs = await connection.getSignaturesForAddress(pda, { limit: 5 });
  return sigs.find((s) => s.err === null)?.signature ?? null;
}

/** Current on-chain status of a commission, or null if its account is gone. */
export async function fetchCommissionStatus(
  shopAuthority: string,
  orderRefHex: string,
): Promise<CommissionStatus | null> {
  if (!/^[0-9a-f]{64}$/.test(orderRefHex)) {
    throw new Error(`Invalid order_ref: ${orderRefHex}`);
  }
  const { program } = await getChain();
  const pda = commissionPda(
    shopPda(toPubkey(shopAuthority, "shop authority")),
    Buffer.from(orderRefHex, "hex"),
  );
  const account = await program.account.commission.fetchNullable(pda);
  return account ? commissionStatusOf(account.status) : null;
}
