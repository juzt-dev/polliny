import { BN, Program } from "@anchor-lang/core";
import {
  type Polliny,
  agentPda,
  commissionPda,
  ixCreateShop,
  ixDeposit,
  ixLock,
  ixRegisterAgent,
  ixRelease,
  shopPda,
  vaultPda,
} from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { Connection, type PublicKey, type TransactionInstruction } from "@solana/web3.js";

/**
 * The only module that speaks the escrow program's own names.
 *
 * The program was built for an affiliate pilot (branch feat/polliny-mvp) and
 * runs unchanged on devnet, so its accounts keep affiliate names. The rest of
 * the app uses the research names on the right:
 *
 *   Shop account + token vault   sponsor reward vault (hold 0, no commission)
 *   Commission account           reward
 *   order_ref seed               reward reference (rewardRef in rewards.ts)
 *   lock_commission              allocate (verifier only)
 *   release                      pay out (anyone; the verifier pays the fees)
 *   Agent account                registered participant wallet
 *   Config.attestor              verifier key
 *
 * See docs/product/polliny.md for what the program does not enforce.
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
  holdSeconds: number;
  freeUnits: string;
  lockedUnits: string;
};

/** The vault's account, the address the sponsor shares to prove the budget. */
export const vaultAddress = (sponsor: PublicKey) => shopPda(sponsor);

/** The token account that holds the vault's USDC. */
export const vaultTokenAddress = (sponsor: PublicKey) => vaultPda(shopPda(sponsor));

/** The reward account of one (study, wallet) reference; it exists once allocated. */
export const rewardAddress = (sponsor: PublicKey, reference: Uint8Array) =>
  commissionPda(shopPda(sponsor), reference);

export async function readVault(program: Program<Polliny>, sponsor: PublicKey): Promise<RewardVault | null> {
  const shop = await program.account.shop.fetchNullable(shopPda(sponsor));
  if (!shop) return null;
  return {
    holdSeconds: Number(shop.holdSeconds.toString()),
    freeUnits: shop.freeBalance.toString(),
    lockedUnits: shop.lockedBalance.toString(),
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

/** Sponsor-signed: opens the vault with hold 0 and no commission rate. */
export const openVaultIx = (sponsor: PublicKey) => ixCreateShop(sponsor, 0, 0);

let builder: Program<Polliny> | undefined;

/** Sponsor-signed: sets the hold of an existing vault to 0 so rewards pay out right away. */
export function clearVaultHoldIx(sponsor: PublicKey): Promise<TransactionInstruction> {
  builder ??= new Program<Polliny>(idl as Polliny, { connection: new Connection("http://127.0.0.1:8899") });
  return builder.methods
    .updateShop(0, new BN(0))
    .accountsStrict({ authority: sponsor, shop: shopPda(sponsor) })
    .instruction();
}

/** Sponsor-signed: moves `units` USDC from the sponsor's wallet into the vault. */
export const depositIx = (sponsor: PublicKey, units: bigint) => ixDeposit(sponsor, units);

/** Participant-signed: creates the wallet's participant account. */
export const registerParticipantIx = (wallet: PublicKey) => ixRegisterAgent(wallet);

/** Verifier-signed: reserves `grossUnits` of the vault for the wallet. */
export const allocateIx = (
  verifier: PublicKey,
  sponsor: PublicKey,
  wallet: PublicKey,
  reference: Uint8Array,
  grossUnits: bigint,
) => ixLock(verifier, sponsor, wallet, reference, grossUnits, grossUnits);

/** Pays an allocated reward to its wallet and the fee to `treasury` (`Config.treasury`). */
export const payOutIx = (
  payer: PublicKey,
  sponsor: PublicKey,
  wallet: PublicKey,
  reference: Uint8Array,
  treasury: PublicKey,
) => ixRelease(payer, sponsor, wallet, reference, treasury);
