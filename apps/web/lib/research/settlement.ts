import "server-only";
import {
  type Connection,
  type Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { type Polliny, agentPda, commissionPda, configPda, ixLock, ixRelease, shopPda } from "@polliny/chain";
import type { Program } from "@anchor-lang/core";
import { classifyChainError, parseSecretKey } from "@/lib/attestor";
import { commissionStatusOf, fetchShopAccount, fetchWalletBalances, getChain } from "@/lib/chain";
import type { Campaign, RewardView } from "@/lib/research/contract";
import { rewardRef, toHex } from "@/lib/research/rewards";
import {
  type RewardRow,
  getReward,
  insertReward,
  listLiveCampaigns,
  listRewards,
  toRewardView,
  updateReward,
} from "@/lib/research/store";

/**
 * Devnet settlement on the deployed escrow program (unchanged, not upgraded):
 * - the sponsor's Shop vault (hold 0) holds the research budget;
 * - after a verified completion the backend verifier (Config.attestor) locks
 *   the grossed-up reward in a Commission PDA seeded by rewardRef(campaign,
 *   wallet), which makes a second allocation for the same wallet fail on chain;
 * - `release` then pays exactly the reward to the participant's ATA and the
 *   platform fee to the treasury. The verifier pays the fees and ATA rent.
 * Claude and ElevenLabs never sign anything; only this module does.
 */

type Ctx = { connection: Connection; program: Program<Polliny>; verifier: Keypair; treasury: PublicKey; feeBps: number };

let ctxPromise: Promise<Ctx> | undefined;

export function setSettlementForTests(ctx: Ctx | undefined): void {
  ctxPromise = ctx ? Promise.resolve(ctx) : undefined;
}

function context(): Promise<Ctx> {
  ctxPromise ??= (async () => {
    const verifier = parseSecretKey(process.env.ATTESTOR_SECRET_KEY);
    const { connection, program } = await getChain();
    const config = await program.account.config.fetch(configPda());
    if (!config.attestor.equals(verifier.publicKey)) {
      throw new Error("ATTESTOR_SECRET_KEY does not match on-chain Config.attestor");
    }
    return { connection, program, verifier, treasury: config.treasury, feeBps: config.feeBps };
  })().catch((err: unknown) => {
    ctxPromise = undefined;
    throw err;
  });
  return ctxPromise;
}

/** Config.fee_bps from chain (read-only; no verifier key needed). */
export async function readFeeBps(): Promise<number> {
  const { program } = await getChain();
  return (await program.account.config.fetch(configPda())).feeBps;
}

function send(ctx: Ctx, ...ixs: TransactionInstruction[]): Promise<string> {
  return sendAndConfirmTransaction(ctx.connection, new Transaction().add(...ixs), [ctx.verifier], {
    commitment: "confirmed",
  });
}

export class ClaimError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: "needs_registration" | "already_claimed" | "in_progress" | "insufficient_funds" | "unfunded" | "chain",
    readonly reward?: RewardView,
  ) {
    super(message);
  }
}

/** Units this campaign still needs free in the vault: unallocated slots * gross. */
export function remainingObligation(campaign: Campaign, allocatedOrPaid: number): bigint {
  const open = Math.max(0, campaign.maxParticipants - allocatedOrPaid);
  return BigInt(open) * BigInt(campaign.grossUnitsPerReward);
}

async function allocatedCount(campaignId: string): Promise<number> {
  return (await listRewards(campaignId)).filter((r) => r.status === "allocated" || r.status === "paid").length;
}

/**
 * Free vault units all of the sponsor's live campaigns (plus `extra`, a draft
 * about to go live) still need.
 */
export async function sponsorObligation(sponsor: string, extra?: Campaign): Promise<bigint> {
  const campaigns = await listLiveCampaigns(sponsor);
  if (extra && !campaigns.some((c) => c.id === extra.id)) campaigns.push(extra);
  let total = 0n;
  for (const c of campaigns) total += remainingObligation(c, await allocatedCount(c.id));
  return total;
}

export async function fundingStatus(campaign: Campaign) {
  const [shop, balances, required] = await Promise.all([
    fetchShopAccount(campaign.sponsorWallet),
    fetchWalletBalances(campaign.sponsorWallet),
    sponsorObligation(campaign.sponsorWallet, campaign),
  ]);
  const problems: string[] = [];
  const free = BigInt(shop?.freeUnits ?? "0");
  if (!shop) problems.push("The sponsor wallet has no on-chain vault yet (create_shop).");
  else if (shop.holdSeconds !== 0) problems.push("The vault hold must be 0 seconds so rewards pay out right after verification.");
  if (free < required) problems.push(`The vault needs ${required - free} more USDC units free.`);
  return {
    shopExists: Boolean(shop),
    holdSeconds: shop?.holdSeconds ?? null,
    vaultFreeUnits: free.toString(),
    vaultLockedUnits: shop?.lockedUnits ?? "0",
    requiredUnits: required.toString(),
    sponsorUsdcUnits: balances.usdcUnits,
    sponsorLamports: balances.lamports,
    ready: problems.length === 0,
    problems,
  };
}

async function commissionState(ctx: Ctx, sponsor: PublicKey, ref: Uint8Array) {
  const account = await ctx.program.account.commission.fetchNullable(commissionPda(shopPda(sponsor), ref));
  return account ? commissionStatusOf(account.status) : null;
}

async function latestTx(ctx: Ctx, sponsor: PublicKey, ref: Uint8Array): Promise<string | null> {
  const sigs = await ctx.connection.getSignaturesForAddress(commissionPda(shopPda(sponsor), ref), { limit: 5 });
  return sigs.find((s) => s.err === null)?.signature ?? null;
}

/**
 * Allocates and pays one verified participant. Idempotent per
 * (campaign, wallet): a paid reward is reported as a rejected duplicate; an
 * interrupted one resumes from the on-chain state.
 */
export async function claimReward(campaign: Campaign, wallet: string, sessionId: string): Promise<RewardView> {
  const ctx = await context();
  const sponsor = new PublicKey(campaign.sponsorWallet);
  const recipient = new PublicKey(wallet);
  const ref = rewardRef(campaign.id, wallet);
  const pda = commissionPda(shopPda(sponsor), ref);

  let row: RewardRow | null = await getReward(campaign.id, wallet);
  if (row?.status === "paid") {
    throw new ClaimError(
      `Duplicate claim rejected: this wallet was already paid for this study (on-chain record ${pda.toBase58()}).`,
      409,
      "already_claimed",
      toRewardView(row),
    );
  }

  if (!(await ctx.program.account.agent.fetchNullable(agentPda(recipient)))) {
    throw new ClaimError("Register the wallet on chain once before claiming.", 409, "needs_registration");
  }

  const gross = BigInt(campaign.grossUnitsPerReward);
  if (!row) {
    // Off-chain backstop of the on-chain balance check: an Unfunded lock would
    // burn this wallet's one reward reference, so refuse before sending it.
    const shop = await fetchShopAccount(campaign.sponsorWallet);
    if (!shop || BigInt(shop.freeUnits) < gross) {
      throw new ClaimError("The study's reward vault does not have enough funds right now.", 402, "insufficient_funds");
    }
    row = await insertReward({
      campaign_id: campaign.id,
      session_id: sessionId,
      wallet,
      order_ref: toHex(ref),
      amount_units: campaign.rewardUnits,
      gross_units: gross.toString(),
    });
    if (!row) throw new ClaimError("A claim for this wallet is already being processed.", 409, "in_progress");
  }

  try {
    let state = await commissionState(ctx, sponsor, ref);
    if (state === null) {
      try {
        const lockTx = await send(ctx, await ixLock(ctx.verifier.publicKey, sponsor, recipient, ref, gross, gross));
        row = await updateReward(row.id, { lock_tx: lockTx, status: "allocating" });
      } catch (err) {
        if (classifyChainError(err).kind !== "already_in_use") throw err;
      }
      state = await commissionState(ctx, sponsor, ref);
    }
    if (state === "Unfunded") {
      row = await updateReward(row.id, { status: "failed", error: "vault was underfunded at allocation" });
      throw new ClaimError("The vault was underfunded when the reward was allocated.", 402, "unfunded", toRewardView(row));
    }
    if (state === "Locked") {
      row = await updateReward(row.id, { status: "allocated", error: null });
      const releaseTx = await send(ctx, await ixRelease(ctx.verifier.publicKey, sponsor, recipient, ref, ctx.treasury));
      row = await updateReward(row.id, { status: "paid", release_tx: releaseTx });
    } else if (state === "Released") {
      row = await updateReward(row.id, {
        status: "paid",
        release_tx: row.release_tx ?? (await latestTx(ctx, sponsor, ref)),
        error: null,
      });
    } else {
      throw new Error(`unexpected commission state ${state}`);
    }
    return toRewardView(row);
  } catch (err) {
    if (err instanceof ClaimError) throw err;
    const message = err instanceof Error ? err.message.slice(0, 300) : "settlement failed";
    row = await updateReward(row.id, { error: message });
    throw new ClaimError(`On-chain settlement failed; try again. (${message})`, 502, "chain", toRewardView(row));
  }
}

/** Lamports a participant needs to create its Agent account and pay the fee. */
const REGISTRATION_LAMPORTS = 3_000_000;
const MAX_DRIP_LAMPORTS = 5_000_000;

/**
 * Devnet only: tops up an eligible participant so it can sign `register_agent`
 * (which the wallet itself must pay for). Capped; skipped when not needed.
 */
export async function prepareRegistration(wallet: string): Promise<{ registered: boolean; dripTx: string | null }> {
  const ctx = await context();
  const owner = new PublicKey(wallet);
  if (await ctx.program.account.agent.fetchNullable(agentPda(owner))) return { registered: true, dripTx: null };
  const balance = await ctx.connection.getBalance(owner);
  if (balance >= REGISTRATION_LAMPORTS) return { registered: false, dripTx: null };
  const lamports = Math.min(MAX_DRIP_LAMPORTS, REGISTRATION_LAMPORTS - balance + 100_000);
  const dripTx = await send(
    ctx,
    SystemProgram.transfer({ fromPubkey: ctx.verifier.publicKey, toPubkey: owner, lamports }),
  );
  return { registered: false, dripTx };
}
