import type { Program } from "@anchor-lang/core";
import {
  type Polliny,
  agentPda,
  commissionPda,
  ixAllocateReward,
  ixCloseStudy,
  ixCreateShop,
  ixCreateStudy,
  ixDeposit,
  ixRegisterAgent,
  ixRelease,
  ixWithdraw,
  shopPda,
  studyPda,
  vaultPda,
} from "@polliny/chain";
import type { PublicKey } from "@solana/web3.js";

/**
 * The only module that speaks the escrow program's own names.
 *
 * The program began as an affiliate escrow (branch feat/polliny-mvp), so some
 * accounts keep affiliate names. The rest of the app uses the research names
 * on the right:
 *
 *   Shop account + token vault   sponsor reward vault
 *   Study account                one study's reserved budget and fixed reward
 *   create_study                 reserve the study budget (sponsor signs)
 *   allocate_reward              allocate (verifier only, fixed amount)
 *   close_study                  close the study, return its unallocated budget
 *   Commission account           reward
 *   reward_ref seed              reward reference (rewardRef in rewards.ts)
 *   release                      pay out (anyone; the verifier pays the fees)
 *   Agent account                registered participant wallet
 *   Config.attestor              verifier key
 *
 * See docs/product/polliny.md for what the program enforces and what it does not.
 */

/** On-chain state of one reward. */
export type RewardState = "allocated" | "paid" | "cancelled" | "unfunded";

const STATE_OF_VARIANT: Record<string, RewardState> = {
  locked: "allocated",
  released: "paid",
  cancelled: "cancelled",
  unfunded: "unfunded",
};

/** A sponsor's reward vault, balances in USDC base units. */
export type RewardVault = {
  freeUnits: string;
  lockedUnits: string;
};

/** One study's on-chain terms and budget, amounts in USDC base units. */
export type StudyBudget = {
  rewardUnits: string;
  grossUnits: string;
  feeBps: number;
  maxRewards: number;
  rewardsAllocated: number;
  /** Budget not yet allocated to a participant. */
  reservedUnits: string;
  closed: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The 16-byte on-chain id of a study: its campaign UUID. */
export function studyId(campaignId: string): Uint8Array {
  if (!UUID.test(campaignId)) throw new Error(`Campaign id is not a UUID: ${campaignId}`);
  const hex = campaignId.replaceAll("-", "");
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(2 * i, 2 * i + 2), 16));
}

/** The vault's account, the address the sponsor shares to prove the budget. */
export const vaultAddress = (sponsor: PublicKey) => shopPda(sponsor);

/** The token account that holds the vault's USDC. */
export const vaultTokenAddress = (sponsor: PublicKey) => vaultPda(shopPda(sponsor));

/** The study account; it exists once the sponsor reserved the budget. */
export const studyAddress = (sponsor: PublicKey, campaignId: string) =>
  studyPda(shopPda(sponsor), studyId(campaignId));

/** The reward account of one reward reference; it exists once allocated. */
export const rewardAddress = (sponsor: PublicKey, reference: Uint8Array) =>
  commissionPda(shopPda(sponsor), reference);

export async function readVault(program: Program<Polliny>, sponsor: PublicKey): Promise<RewardVault | null> {
  const shop = await program.account.shop.fetchNullable(shopPda(sponsor));
  if (!shop) return null;
  return { freeUnits: shop.freeBalance.toString(), lockedUnits: shop.lockedBalance.toString() };
}

export async function readStudy(
  program: Program<Polliny>,
  sponsor: PublicKey,
  campaignId: string,
): Promise<StudyBudget | null> {
  const study = await program.account.study.fetchNullable(studyAddress(sponsor, campaignId));
  if (!study) return null;
  return {
    rewardUnits: study.rewardUnits.toString(),
    grossUnits: study.grossUnits.toString(),
    feeBps: study.feeBps,
    maxRewards: study.maxRewards,
    rewardsAllocated: study.rewardsAllocated,
    reservedUnits: study.reservedUnits.toString(),
    closed: study.closed,
  };
}

/** Anchor decodes the status enum as `{ locked: {} }`. */
export function rewardStateOf(status: object): RewardState {
  const variant = Object.keys(status)[0] ?? "";
  const state = STATE_OF_VARIANT[variant];
  if (!state) throw new Error(`Unknown reward state ${variant}`);
  return state;
}

/** The reward's on-chain state, or null when it was never allocated. */
export async function readRewardState(
  program: Program<Polliny>,
  sponsor: PublicKey,
  reference: Uint8Array,
): Promise<RewardState | null> {
  const reward = await program.account.commission.fetchNullable(rewardAddress(sponsor, reference));
  return reward ? rewardStateOf(reward.status) : null;
}

/** Whether the wallet has its participant account, which the program requires before a payout. */
export async function isRegistered(program: Program<Polliny>, wallet: PublicKey): Promise<boolean> {
  return (await program.account.agent.fetchNullable(agentPda(wallet))) !== null;
}

/** Sponsor-signed: opens the vault. Study rewards ignore the vault's hold and commission rate. */
export const openVaultIx = (sponsor: PublicKey) => ixCreateShop(sponsor, 0, 0);

/** Sponsor-signed: moves `units` USDC from the sponsor's wallet into the vault. */
export const depositIx = (sponsor: PublicKey, units: bigint) => ixDeposit(sponsor, units);

/** Sponsor-signed: moves `units` of the vault's free balance back to the sponsor's USDC account. */
export const withdrawIx = (sponsor: PublicKey, units: bigint) => ixWithdraw(sponsor, units);

/**
 * Sponsor-signed: reserves `maxRewards` rewards of `rewardUnits` for the
 * study, plus the platform fee the program computes, out of the vault's free
 * balance.
 */
export const reserveStudyIx = (sponsor: PublicKey, campaignId: string, rewardUnits: bigint, maxRewards: number) =>
  ixCreateStudy(sponsor, studyId(campaignId), rewardUnits, maxRewards);

/**
 * Sponsor-signed: closes the study and returns its unallocated budget to the
 * vault's free balance. Rewards allocated before the close still pay out.
 */
export const closeStudyIx = (sponsor: PublicKey, campaignId: string) => ixCloseStudy(sponsor, studyId(campaignId));

/** Participant-signed: creates the wallet's participant account. */
export const registerParticipantIx = (wallet: PublicKey) => ixRegisterAgent(wallet);

/** Verifier-signed: allocates the study's fixed reward to the wallet. */
export const allocateIx = (
  verifier: PublicKey,
  sponsor: PublicKey,
  campaignId: string,
  wallet: PublicKey,
  reference: Uint8Array,
) => ixAllocateReward(verifier, sponsor, studyId(campaignId), wallet, reference);

/** Pays an allocated reward to its wallet and the fee to `treasury` (`Config.treasury`). */
export const payOutIx = (
  payer: PublicKey,
  sponsor: PublicKey,
  wallet: PublicKey,
  reference: Uint8Array,
  treasury: PublicKey,
) => ixRelease(payer, sponsor, wallet, reference, treasury);
