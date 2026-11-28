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
import { type Polliny, configPda, fromUnits } from "@polliny/chain";
import type { Program } from "@anchor-lang/core";
import { classifyChainError, parseSecretKey } from "@/lib/verifier";
import { fetchRewardVault, fetchStudy, fetchWalletBalances, getChain } from "@/lib/chain";
import {
  allocateIx,
  isRegistered,
  payOutIx,
  readRewardState,
  readStudy,
  rewardAddress,
  studyAddress,
} from "@/lib/escrow";
import type { Campaign, FundingStatus, RewardView } from "@/lib/research/contract";
import { rewardRef, toHex } from "@/lib/research/rewards";
import {
  type RewardRow,
  claimRegistrationDrip,
  getReward,
  insertReward,
  recordRegistrationDripTx,
  releaseRegistrationDrip,
  toRewardView,
  updateReward,
} from "@/lib/research/store";

/**
 * Devnet settlement through the escrow adapter (lib/escrow.ts):
 * - the sponsor reserves the study's whole budget on chain (create_study),
 *   which fixes the reward and the participant count;
 * - after a verified completion the verifier allocates the study's fixed
 *   reward at rewardAddress(sponsor, rewardRef(study, wallet)); the program
 *   checks the reference, so a second allocation for the same wallet fails;
 * - the payout then sends exactly the reward to the participant and the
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
    readonly code:
      | "needs_registration"
      | "already_claimed"
      | "in_progress"
      | "study_unavailable"
      | "chain"
      | "top_up_used",
    readonly reward?: RewardView,
  ) {
    super(message);
  }
}

/**
 * Whether the study can go live: the vault exists and the study's budget is
 * reserved on chain with the draft's exact terms.
 */
export async function fundingStatus(campaign: Campaign): Promise<FundingStatus> {
  const [vault, study, balances] = await Promise.all([
    fetchRewardVault(campaign.sponsorWallet),
    fetchStudy(campaign.sponsorWallet, campaign.id),
    fetchWalletBalances(campaign.sponsorWallet),
  ]);
  const budget = BigInt(campaign.grossUnitsPerReward) * BigInt(campaign.maxParticipants);
  const free = BigInt(vault?.freeUnits ?? "0");
  const deposit = study || free >= budget ? 0n : budget - free;
  const problems: string[] = [];
  if (!vault) problems.push("The sponsor wallet has no reward vault yet.");
  if (!study) {
    problems.push(
      deposit > 0n
        ? `Deposit ${fromUnits(deposit)} more USDC, then reserve the study budget.`
        : "Reserve the study budget on chain.",
    );
  } else if (study.closed) {
    problems.push("The on-chain study is closed.");
  } else if (
    study.rewardUnits !== campaign.rewardUnits ||
    study.maxRewards !== campaign.maxParticipants ||
    study.grossUnits !== campaign.grossUnitsPerReward
  ) {
    problems.push(
      `The on-chain study pays ${fromUnits(BigInt(study.rewardUnits))} USDC to ${study.maxRewards} participants; the draft no longer matches it.`,
    );
  }
  return {
    vaultExists: Boolean(vault),
    vaultFreeUnits: free.toString(),
    budgetUnits: budget.toString(),
    depositUnits: deposit.toString(),
    studyAccount: studyAddress(new PublicKey(campaign.sponsorWallet), campaign.id).toBase58(),
    study: study && {
      reservedUnits: study.reservedUnits,
      rewardsAllocated: study.rewardsAllocated,
      maxRewards: study.maxRewards,
      closed: study.closed,
    },
    sponsorUsdcUnits: balances.usdcUnits,
    sponsorLamports: balances.lamports,
    ready: problems.length === 0,
    problems,
  };
}

async function latestTx(ctx: Ctx, sponsor: PublicKey, ref: Uint8Array): Promise<string | null> {
  const sigs = await ctx.connection.getSignaturesForAddress(rewardAddress(sponsor, ref), { limit: 5 });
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
  const ref = rewardRef(studyAddress(sponsor, campaign.id), recipient);

  let row: RewardRow | null = await getReward(campaign.id, wallet);
  if (row?.status === "paid") {
    throw new ClaimError(
      `Duplicate claim rejected: this wallet was already paid for this study (on-chain record ${rewardAddress(sponsor, ref).toBase58()}).`,
      409,
      "already_claimed",
      toRewardView(row),
    );
  }

  if (!(await isRegistered(ctx.program, recipient))) {
    throw new ClaimError("Register the wallet on chain once before claiming.", 409, "needs_registration");
  }

  if (!row) {
    const study = await readStudy(ctx.program, sponsor, campaign.id);
    if (!study || study.closed || study.rewardsAllocated >= study.maxRewards) {
      throw new ClaimError("This study has no reward budget left on chain.", 402, "study_unavailable");
    }
    row = await insertReward({
      campaign_id: campaign.id,
      session_id: sessionId,
      wallet,
      order_ref: toHex(ref),
      amount_units: study.rewardUnits,
      gross_units: study.grossUnits,
    });
    if (!row) throw new ClaimError("A claim for this wallet is already being processed.", 409, "in_progress");
  }

  try {
    let state = await readRewardState(ctx.program, sponsor, ref);
    if (state === null) {
      try {
        const lockTx = await send(ctx, await allocateIx(ctx.verifier.publicKey, sponsor, campaign.id, recipient, ref));
        row = await updateReward(row.id, { lock_tx: lockTx, status: "allocating" });
      } catch (err) {
        if (classifyChainError(err).kind !== "already_in_use") throw err;
      }
      state = await readRewardState(ctx.program, sponsor, ref);
    }
    if (state === "allocated") {
      row = await updateReward(row.id, { status: "allocated", error: null });
      const releaseTx = await send(ctx, await payOutIx(ctx.verifier.publicKey, sponsor, recipient, ref, ctx.treasury));
      row = await updateReward(row.id, { status: "paid", release_tx: releaseTx });
    } else if (state === "paid") {
      row = await updateReward(row.id, {
        status: "paid",
        release_tx: row.release_tx ?? (await latestTx(ctx, sponsor, ref)),
        error: null,
      });
    } else {
      throw new Error(`unexpected reward state ${state}`);
    }
    return toRewardView(row);
  } catch (err) {
    if (err instanceof ClaimError) throw err;
    const message = err instanceof Error ? err.message.slice(0, 300) : "settlement failed";
    row = await updateReward(row.id, { error: message });
    throw new ClaimError(`On-chain settlement failed; try again. (${message})`, 502, "chain", toRewardView(row));
  }
}

/** Lamports a participant needs to create its participant account and pay the fee. */
const REGISTRATION_LAMPORTS = 3_000_000;
const MAX_DRIP_LAMPORTS = 5_000_000;

/**
 * Devnet only: tops up an eligible participant so it can sign its
 * registration (which the wallet itself must pay for). Capped per transfer
 * and limited to one top-up per wallet, recorded before the transfer is sent.
 */
export async function prepareRegistration(wallet: string): Promise<{ registered: boolean; dripTx: string | null }> {
  const ctx = await context();
  const owner = new PublicKey(wallet);
  if (await isRegistered(ctx.program, owner)) return { registered: true, dripTx: null };
  const balance = await ctx.connection.getBalance(owner);
  if (balance >= REGISTRATION_LAMPORTS) return { registered: false, dripTx: null };
  const lamports = Math.min(MAX_DRIP_LAMPORTS, REGISTRATION_LAMPORTS - balance + 100_000);
  if (!(await claimRegistrationDrip(wallet, lamports))) {
    throw new ClaimError(
      "This wallet already received its registration top-up (or one is in progress; try again in two minutes). Otherwise add devnet SOL to it and register.",
      409,
      "top_up_used",
    );
  }
  let dripTx: string;
  try {
    dripTx = await send(ctx, SystemProgram.transfer({ fromPubkey: ctx.verifier.publicKey, toPubkey: owner, lamports }));
  } catch (err) {
    await releaseRegistrationDrip(wallet);
    throw err;
  }
  await recordRegistrationDripTx(wallet, dripTx);
  return { registered: false, dripTx };
}
