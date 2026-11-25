import "server-only";
import { type BN, type Program, utils } from "@anchor-lang/core";
import {
  type Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  type Polliny,
  commissionPda,
  configPda,
  ixCancel,
  ixLock,
  orderRef,
  shopPda,
} from "@polliny/chain";
import { commissionStatusOf, getChain } from "@/lib/chain";
import { getDb } from "@/lib/db";
import type { CommissionRow } from "@/lib/shopify/events";

/** A failure that retrying the same webhook cannot fix (logged, answered 200). */
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}

/** Program errors (errors.rs) that make a retry pointless. */
const PERMANENT_PROGRAM_ERRORS: { name: string; code?: number }[] = [
  { name: "NotLocked", code: 6004 },
  { name: "InvalidRefund", code: 6006 },
  { name: "AgentNotRegistered", code: 6007 },
  // Planned on-chain hold-window check on cancel (follow-up program task); its
  // code is not assigned yet, so it is matched by its Anchor error name only.
  { name: "HoldWindowPassed" },
];

/** SPL Memo program (v2); a memo needs no signer accounts. */
export const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
);

function memoIx(memo: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [],
    data: Buffer.from(memo, "utf8"),
  });
}

/** RPC reports memos as "[len] text", several joined by "; ". */
function hasMemo(field: string | null | undefined, memo: string): boolean {
  if (!field) return false;
  return field.split("; ").some((part) => part.replace(/^\[\d+\] /, "") === memo);
}

export type ChainErrorKind =
  | { kind: "already_in_use" }
  | { kind: "permanent"; name: string }
  | { kind: "transient" };

/**
 * Classify a send/confirm failure from its message and simulation logs:
 * `already in use` means the Commission PDA exists (the order was locked
 * before); listed program errors are permanent; anything else is transient.
 */
export function classifyChainError(err: unknown): ChainErrorKind {
  const parts = [err instanceof Error ? err.message : String(err)];
  const logs =
    typeof err === "object" && err !== null
      ? (err as { logs?: unknown }).logs
      : undefined;
  if (Array.isArray(logs)) parts.push(...logs.map(String));
  const text = parts.join("\n");

  if (/already in use/i.test(text)) return { kind: "already_in_use" };
  for (const { name, code } of PERMANENT_PROGRAM_ERRORS) {
    if (
      text.includes(`Error Code: ${name}`) ||
      (code !== undefined &&
        (text.includes(`custom program error: 0x${code.toString(16)}`) ||
          text.includes(`"Custom":${code}`)))
    ) {
      return { kind: "permanent", name };
    }
  }
  return { kind: "transient" };
}

const SECRET_KEY_FORMAT =
  "ATTESTOR_SECRET_KEY must be a JSON array of 64 bytes or a base58 64-byte secret key";

/** The 64 secret-key bytes of a JSON array or base58 string, or null. */
function secretKeyBytes(value: string): Uint8Array | null {
  if (value.startsWith("[")) {
    let bytes: unknown;
    try {
      bytes = JSON.parse(value);
    } catch {
      return null;
    }
    const valid =
      Array.isArray(bytes) &&
      bytes.length === 64 &&
      bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255);
    return valid ? Uint8Array.from(bytes as number[]) : null;
  }
  try {
    const bytes = utils.bytes.bs58.decode(value);
    return bytes.length === 64 ? Uint8Array.from(bytes) : null;
  } catch {
    return null;
  }
}

/**
 * `ATTESTOR_SECRET_KEY`: a Solana keypair file's content (JSON array of 64
 * bytes) or the same 64 bytes in base58 (a wallet's private-key export).
 * Errors never echo the value: it is a private key.
 */
export function parseSecretKey(raw: string | undefined): Keypair {
  const value = raw?.trim();
  if (!value) {
    throw new Error("Missing required environment variable: ATTESTOR_SECRET_KEY");
  }
  const bytes = secretKeyBytes(value);
  if (!bytes) throw new Error(SECRET_KEY_FORMAT);
  try {
    return Keypair.fromSecretKey(bytes);
  } catch {
    throw new Error(`${SECRET_KEY_FORMAT} (its public-key half does not match)`);
  }
}

export type AttestorContext = {
  connection: Connection;
  attestor: Keypair;
  program: Program<Polliny>;
};
type Ctx = AttestorContext;

let ctxPromise: Promise<Ctx> | undefined;

/** Test helper: use a stub connection/program instead of SOLANA_RPC_URL. */
export function setAttestorContextForTests(ctx: AttestorContext | undefined): void {
  ctxPromise = ctx ? Promise.resolve(ctx) : undefined;
}

/**
 * Shared devnet-checked connection (lib/chain) + attestor key. On first use
 * the key is compared with `Config.attestor`: with the wrong key every lock
 * fails on chain with Unauthorized, so say so loudly. The failure is not
 * cached and stays transient (500, Shopify retries) until the key is fixed.
 */
function context(): Promise<Ctx> {
  ctxPromise ??= (async () => {
    const attestor = parseSecretKey(process.env.ATTESTOR_SECRET_KEY);
    const { connection, program } = await getChain();
    const config = await program.account.config.fetch(configPda());
    if (!config.attestor.equals(attestor.publicKey)) {
      console.error(
        `[attestor] ATTESTOR_SECRET_KEY is the key of ${attestor.publicKey.toBase58()}, ` +
          `but on-chain Config.attestor is ${config.attestor.toBase58()}: ` +
          "orders cannot be locked until the key or Config is fixed",
      );
      throw new Error("Attestor key does not match on-chain Config.attestor");
    }
    return { connection, attestor, program };
  })().catch((err: unknown) => {
    // Do not cache a failure (e.g. RPC down): the next webhook retries it.
    ctxPromise = undefined;
    throw err;
  });
  return ctxPromise;
}

function toPubkey(value: string, label: string): PublicKey {
  try {
    return new PublicKey(value);
  } catch {
    throw new PermanentError(`Invalid ${label}: ${value}`);
  }
}

function send(ctx: Ctx, ...ixs: TransactionInstruction[]): Promise<string> {
  return sendAndConfirmTransaction(
    ctx.connection,
    new Transaction().add(...ixs),
    [ctx.attestor],
    { commitment: "confirmed" },
  );
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

function dbUnits(value: BN): number {
  const n = Number(value.toString());
  if (!Number.isSafeInteger(n)) throw new Error(`Amount ${value} overflows`);
  return n;
}

type CommissionAccount = Awaited<
  ReturnType<Program<Polliny>["account"]["commission"]["fetch"]>
>;

/** The commission row fields that mirror the on-chain account. */
async function readCommission(ctx: Ctx, pda: PublicKey) {
  return rowFields(await ctx.program.account.commission.fetch(pda));
}

function rowFields(account: CommissionAccount) {
  const unlockTs = Number(account.unlockTs.toString());
  return {
    agent_wallet: account.agent.toBase58(),
    subtotal_units: dbUnits(account.orderSubtotal),
    amount_units: dbUnits(account.amount),
    status: commissionStatusOf(account.status),
    unlock_ts: unlockTs > 0 ? new Date(unlockTs * 1000).toISOString() : null,
  };
}

/** Best effort: the oldest successful tx on a Commission PDA is its lock. */
async function findLockSignature(
  connection: Connection,
  pda: PublicKey,
): Promise<string | null> {
  try {
    const sigs = await connection.getSignaturesForAddress(
      pda,
      { limit: 1000 },
      "confirmed",
    );
    return sigs.filter((s) => s.err === null).at(-1)?.signature ?? null;
  } catch {
    return null;
  }
}

export type ShopRef = { id: string; authority: string; shop_domain: string };

/** The shop's on-chain `commission_bps`. */
export async function getShopCommissionBps(authority: string): Promise<number> {
  const ctx = await context();
  const shop = await ctx.program.account.shop.fetchNullable(
    shopPda(toPubkey(authority, "shop authority")),
  );
  if (!shop) {
    // Transient on purpose: Shopify keeps retrying while the shop finishes
    // on-chain onboarding, instead of the commission being dropped.
    throw new Error(`Shop ${authority} has no on-chain account yet`);
  }
  return shop.commissionBps;
}

/**
 * For a cancel/refund that arrives before its lock row: if the Commission PDA
 * exists (the lock landed but its row was not saved yet), upsert the row from
 * chain and return it; null when the order was never locked.
 */
export async function syncCommissionFromChain(args: {
  shop: ShopRef;
  shopifyOrderId: string;
}): Promise<CommissionRow | null> {
  const ctx = await context();
  const authority = toPubkey(args.shop.authority, "shop authority");
  const ref = orderRef(args.shop.shop_domain, args.shopifyOrderId);
  const pda = commissionPda(shopPda(authority), ref);
  const account = await ctx.program.account.commission.fetchNullable(pda);
  if (!account) return null;

  const signature = await findLockSignature(ctx.connection, pda);
  const { data, error } = await getDb()
    .from("commissions")
    .upsert(
      {
        order_ref: hex(ref),
        shop_id: args.shop.id,
        shopify_order_id: args.shopifyOrderId,
        ...rowFields(account),
        ...(signature ? { lock_tx: signature } : {}),
      },
      { onConflict: "order_ref" },
    )
    .select("*")
    .single();
  if (error) throw new Error(`Failed to save commission: ${error.message}`);
  return data;
}

/**
 * Lock the commission for a paid order and upsert its `commissions` row from
 * the on-chain account (Locked or Unfunded). If the Commission PDA already
 * exists, the order was locked before: the row is synced instead. Returns the
 * lock signature (null if it could not be recovered for an existing PDA).
 */
export async function lock(args: {
  shop: ShopRef;
  shopifyOrderId: string;
  agentWallet: string;
  subtotalUnits: bigint;
  amountUnits: bigint;
}): Promise<string | null> {
  const ctx = await context();
  const authority = toPubkey(args.shop.authority, "shop authority");
  const agentWallet = toPubkey(args.agentWallet, "agent wallet");
  const ref = orderRef(args.shop.shop_domain, args.shopifyOrderId);
  const pda = commissionPda(shopPda(authority), ref);

  let signature: string | null;
  try {
    signature = await send(
      ctx,
      await ixLock(
        ctx.attestor.publicKey,
        authority,
        agentWallet,
        ref,
        args.subtotalUnits,
        args.amountUnits,
      ),
    );
  } catch (err) {
    const kind = classifyChainError(err);
    if (kind.kind === "permanent") {
      throw new PermanentError(`lock_commission failed: ${kind.name}`);
    }
    if (kind.kind !== "already_in_use") throw err;
    signature = await findLockSignature(ctx.connection, pda);
  }

  const { error } = await getDb()
    .from("commissions")
    .upsert(
      {
        order_ref: hex(ref),
        shop_id: args.shop.id,
        shopify_order_id: args.shopifyOrderId,
        ...(await readCommission(ctx, pda)),
        ...(signature ? { lock_tx: signature } : {}),
      },
      { onConflict: "order_ref" },
    );
  if (error) throw new Error(`Failed to save commission: ${error.message}`);
  return signature;
}

/** A successful tx on the Commission PDA that carries `memo`, if any. */
async function findMemoSignature(
  connection: Connection,
  pda: PublicKey,
  memo: string,
): Promise<string | null> {
  // Throws on RPC failure: sending without this check could apply a refund twice.
  const sigs = await connection.getSignaturesForAddress(
    pda,
    { limit: 50 },
    "confirmed",
  );
  return sigs.find((s) => s.err === null && hasMemo(s.memo, memo))?.signature ?? null;
}

/**
 * Cancel (refund >= subtotal) or scale down (smaller refund) a Locked
 * commission, then update its row from the on-chain account. The tx carries
 * `memo` (`polliny:refund:<id>` / `polliny:cancel:<order id>`); when a
 * successful tx with that memo is already on the Commission PDA (a retried
 * delivery whose first attempt landed), nothing is sent and the row is only
 * synced. Returns the cancel signature.
 */
export async function cancel(args: {
  shop: ShopRef;
  orderRefHex: string;
  refundUnits: bigint;
  memo: string;
}): Promise<string> {
  const ctx = await context();
  const authority = toPubkey(args.shop.authority, "shop authority");
  const ref = Uint8Array.from(Buffer.from(args.orderRefHex, "hex"));
  if (ref.length !== 32) {
    throw new PermanentError(`Invalid order ref ${args.orderRefHex}`);
  }
  const pda = commissionPda(shopPda(authority), ref);
  const db = getDb();

  const sendCancel = async (): Promise<string> => {
    try {
      return await send(
        ctx,
        await ixCancel(ctx.attestor.publicKey, authority, ref, args.refundUnits),
        memoIx(args.memo),
      );
    } catch (err) {
      const kind = classifyChainError(err);
      if (kind.kind !== "permanent") throw err;
      if (kind.name === "NotLocked") {
        // The row is stale (e.g. an earlier cancel landed but was not saved).
        const { error } = await db
          .from("commissions")
          .update(await readCommission(ctx, pda))
          .eq("order_ref", args.orderRefHex);
        if (error) throw new Error(`Failed to sync commission: ${error.message}`);
      }
      throw new PermanentError(`cancel_commission failed: ${kind.name}`);
    }
  };

  const signature =
    (await findMemoSignature(ctx.connection, pda, args.memo)) ??
    (await sendCancel());

  const { error } = await db
    .from("commissions")
    .update({ ...(await readCommission(ctx, pda)), cancel_tx: signature })
    .eq("order_ref", args.orderRefHex);
  if (error) throw new Error(`Failed to save commission: ${error.message}`);
  return signature;
}
