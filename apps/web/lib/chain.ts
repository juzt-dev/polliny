import "server-only";
import { Program } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { type Polliny, USDC_MINT, assertDevnet, parseRpcUrl } from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { type RewardVault, type StudyBudget, readStudy, readVault, vaultTokenAddress } from "@/lib/escrow";
import { MAX_TX_VERSION, mapLimit } from "@/lib/research/analytics";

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

function toPubkey(value: string, label: string): PublicKey {
  const key = parseWallet(value);
  if (!key) throw new Error(`Invalid ${label}: ${value}`);
  return key;
}

/** A sponsor's reward vault, uncached (balances change), or null if not opened. */
export async function fetchRewardVault(sponsor: string): Promise<RewardVault | null> {
  const { program } = await getChain();
  return readVault(program, toPubkey(sponsor, "sponsor wallet"));
}

/** A study's on-chain budget, uncached, or null before the sponsor reserved it. */
export async function fetchStudy(sponsor: string, campaignId: string): Promise<StudyBudget | null> {
  const { program } = await getChain();
  return readStudy(program, toPubkey(sponsor, "sponsor wallet"), campaignId);
}

/** How many vault transactions are fetched at once; public RPCs rate-limit batches and bursts. */
const VAULT_TX_CONCURRENCY = 2;

/**
 * The latest changes of a sponsor's vault token account, newest first: one
 * entry per successful transaction that touched it, with the signed change in
 * USDC base units (0 when the balance did not move). Transactions are fetched
 * one per request, a few at a time: public devnet answers a JSON-RPC batch of
 * them with 429. A transaction that cannot be read (refused, or null from the
 * node) drops only its own entry; when none can be read the call throws, so an
 * outage never looks like no activity.
 */
export async function fetchVaultMoves(
  sponsor: string,
  limit: number,
): Promise<{ signature: string; at: string | null; delta: bigint }[]> {
  const { connection } = await getChain();
  const token = vaultTokenAddress(toPubkey(sponsor, "sponsor wallet"));
  const sigs = (await connection.getSignaturesForAddress(token, { limit })).filter((s) => !s.err);
  if (sigs.length === 0) return [];
  const failures: unknown[] = [];
  const txs = await mapLimit(sigs, VAULT_TX_CONCURRENCY, (s) =>
    connection
      // Asking for an older version than the transaction's makes the RPC refuse it.
      .getParsedTransaction(s.signature, { maxSupportedTransactionVersion: MAX_TX_VERSION, commitment: "confirmed" })
      .catch((err: unknown) => {
        failures.push(err);
        return null;
      }),
  );
  const moves = sigs.flatMap((s, i) => {
    const tx = txs[i];
    if (!tx?.meta) return [];
    const index = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.equals(token));
    const amount = (list: typeof tx.meta.preTokenBalances) =>
      BigInt(list?.find((b) => b.accountIndex === index)?.uiTokenAmount.amount ?? "0");
    return [
      {
        signature: s.signature,
        at: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
        delta: index < 0 ? 0n : amount(tx.meta.postTokenBalances) - amount(tx.meta.preTokenBalances),
      },
    ];
  });
  // Count refused reads and transactions the node returned as null alike.
  if (moves.length === 0) throw failures[0] ?? new Error("vault transactions could not be read");
  if (moves.length < sigs.length) {
    console.warn(`[chain] vault activity: ${sigs.length - moves.length} of ${sigs.length} transactions unreadable`, failures[0]);
  }
  return moves;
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
