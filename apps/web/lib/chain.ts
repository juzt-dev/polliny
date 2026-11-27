import "server-only";
import { Program } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { type Polliny, USDC_MINT, assertDevnet, parseRpcUrl, shopPda } from "@polliny/chain";
import idl from "@polliny/chain/idl";

/** Read-only view of the program: no signer, devnet checked once per process. */
export type ChainContext = {
  connection: Connection;
  program: Program<Polliny>;
};

/** States of a reward (Commission) account, as the program names them. */
export const COMMISSION_STATUSES = ["Locked", "Released", "Cancelled", "Unfunded"] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];

/** A sponsor's vault account (the program's Shop), balances in USDC base units. */
export type OnchainShop = {
  holdSeconds: number;
  freeUnits: string;
  lockedUnits: string;
  amountReleasedUnits: string;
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

/** Anchor decodes an enum as `{ locked: {} }`; map it to the status name. */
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

/** A sponsor's vault account, uncached (balances change), or null if not created. */
export async function fetchShopAccount(sponsor: string): Promise<OnchainShop | null> {
  const { program } = await getChain();
  const shop = await program.account.shop.fetchNullable(shopPda(toPubkey(sponsor, "sponsor wallet")));
  if (!shop) return null;
  return {
    holdSeconds: Number(shop.holdSeconds.toString()),
    freeUnits: shop.freeBalance.toString(),
    lockedUnits: shop.lockedBalance.toString(),
    amountReleasedUnits: shop.amountReleased.toString(),
  };
}

/** A wallet's SOL (lamports) and devnet USDC (base units; 0 when it has no USDC account). */
export async function fetchWalletBalances(wallet: string): Promise<{ lamports: number; usdcUnits: string }> {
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
