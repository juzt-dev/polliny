import { createHash } from "node:crypto";
import type { PublicKey } from "@solana/web3.js";

/**
 * Reward arithmetic on top of the deployed escrow program.
 *
 * The program's `release` pays `amount - floor(amount * fee_bps / 10_000)`
 * to the recipient and the fee to the platform treasury. The participant must
 * receive exactly the disclosed reward, so each reward is grossed up to the
 * smallest `gross` whose payout equals `reward`. `create_study` computes the
 * same gross on chain; the app computes it to show the draft's cost. The
 * difference is the platform service fee, paid by the sponsor's vault, never
 * by the participant.
 */

const BPS = 10_000n;

export function payoutOf(gross: bigint, feeBps: number): bigint {
  return gross - (gross * BigInt(feeBps)) / BPS;
}

/** Smallest gross with payoutOf(gross) === reward; throws if none exists. */
export function grossForPayout(reward: bigint, feeBps: number): bigint {
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps >= 10_000) {
    throw new RangeError(`feeBps must be an integer in 0..9999, got ${feeBps}`);
  }
  if (reward <= 0n) throw new RangeError("reward must be positive");
  // payout is monotonic non-decreasing in gross; start just below the exact inverse.
  let gross = (reward * BPS) / (BPS - BigInt(feeBps));
  if (gross < reward) gross = reward;
  while (payoutOf(gross, feeBps) < reward) gross++;
  while (gross > reward && payoutOf(gross - 1n, feeBps) >= reward) gross--;
  if (payoutOf(gross, feeBps) !== reward) {
    throw new Error(`no gross amount pays exactly ${reward} at ${feeBps} bps`);
  }
  return gross;
}

/**
 * 32-byte reference of one wallet's reward in one study:
 * sha256("research" || study account || wallet). The program recomputes it,
 * so the verifier cannot pick another, and it seeds the reward account, so a
 * second allocation for the same pair fails on chain: one reward per wallet
 * per study.
 */
export function rewardRef(study: PublicKey, wallet: PublicKey): Uint8Array {
  return Uint8Array.from(
    createHash("sha256").update("research").update(study.toBytes()).update(wallet.toBytes()).digest(),
  );
}

export const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
